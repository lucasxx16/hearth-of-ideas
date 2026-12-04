"""Opt-in local adapters. Never grant approvals or read transcripts."""
from __future__ import annotations
import argparse
import hashlib
import importlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit

APPS={
 'claude-code':('Claude Code','hearth_monitor_claude_codex'),
 'codex-cli':('Codex CLI','hearth_monitor_claude_codex'),
 'codex-desktop':('Codex Desktop','hearth_monitor_claude_codex'),
 'cursor':('Cursor','hearth_monitor_cursor_kiro'),
 'kiro':('Kiro','hearth_monitor_cursor_kiro'),
 'pi':('Pi','hearth_monitor_pi_dsh'),
 'dsh':('DSH','hearth_monitor_dsh'),
 'opencode-cli':('OpenCode CLI','hearth_monitor_opencode'),
 'pytorch':('PyTorch',None),
 'ollama':('Ollama','hearth_monitor_ollama'),
}
ALIASES={'claude':'claude-code','claude code':'claude-code','codex':'codex-desktop','codex cli':'codex-cli','codex desktop':'codex-desktop','torch':'pytorch'}
MAX_HOOK=262144

def default_root():
    return Path(os.environ.get('LOCALAPPDATA',str(Path.home()))) / 'Hearth22'

def normalize(value):
    folded=' '.join(value.strip().lower().split())
    return ALIASES.get(folded,folded.replace(' ','-'))

def atomic_json(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8',dir=path.parent,suffix='.tmp',delete=False) as f:
            temp=f.name
            json.dump(value,f,ensure_ascii=False)
        os.replace(temp,path)
    finally:
        if temp and os.path.exists(temp): os.unlink(temp)

def filtered_link(value):
    if not isinstance(value,str) or len(value)>2048 or any(ord(c)<32 for c in value): return ''
    try:
        x=urlsplit(value)
        if x.scheme!='https' or x.username or x.password or x.port is not None: return ''
        if x.hostname=='chatgpt.com' and (x.path.startswith(('/c/','/g/','/codex/','/scheduled/')) or (x.path=='/dots' and 'id=' in x.query)): return value
        if x.hostname=='flow.google.com' and x.path.startswith('/project/'): return value
    except ValueError: pass
    return ''

def hook_event(app,payload):
    if not isinstance(payload,dict): return None
    e=payload.get('hook_event_name', payload.get('event',payload.get('method')))
    n=payload.get('notification_type')
    if not isinstance(e,str): return None
    key=re.sub(r'[^a-z/]','',e.lower())
    params=payload.get('params')
    params=params if isinstance(params,dict) else {}
    session=next((v for v in (payload.get('session_id'),payload.get('thread_id'),payload.get('conversation_id'),params.get('threadId')) if isinstance(v,str) and 0<len(v)<=180),None)
    # Approval preflight is not evidence of an actual user-facing wait.
    if app=='claude-code' and key=='notification' and n=='permission_prompt': return ('need',session)
    if app=='claude-code' and key=='permissionrequest' and payload.get('tool_name')=='AskUserQuestion': return ('need',session)
    if app in ('codex-cli','codex-desktop') and key in ('item/commandexecution/requestapproval','item/filechange/requestapproval','item/permissions/requestapproval','item/tool/requestuserinput','mcpserver/elicitation/request'): return ('need',session)
    if key in ('stop','sessionend','serverrequest/resolved'): return ('close',session)
    return None

def bridge(root,app,payload,target=''):
    event=hook_event(app,payload)
    if not event or not event[1]: return False
    typ,session=event
    scope=hashlib.sha256((app+'\0'+session).encode()).hexdigest()[:28]
    cursor=root/'monitor-state'/(scope+'.json')
    try: prev=json.loads(cursor.read_text(encoding='utf-8'))
    except (OSError,ValueError): prev={}
    now=int(time.time()*1000)
    if typ=='need':
        if prev.get('state')=='pending' and prev.get('until',0)>now: return True
        event_id='monitor-'+scope+'-'+str(now)
        until=now+600_000
        cleaned=filtered_link(target)
        key=str(payload.get('hook_event_name',payload.get('event',payload.get('method','')))).lower()
        kind='question' if payload.get('tool_name')=='AskUserQuestion' or 'requestuserinput' in key or 'elicitation' in key else 'approval'
        atomic_json(root/'action-inbox'/(event_id+'.json'),{
            'schema':1,'id':event_id,'app':app,'kind':kind,'title':APPS[app][0]+' 正在等你处理',
            'detail':'请在原应用处理。未保存指令、对话、工具参数或审批答案。',
            'url':cleaned,'expires_at':until,'state':'pending',
        })
        atomic_json(cursor,{'state':'pending','id':event_id,'until':until})
        return True
    prev_id=prev.get('id','')
    if prev.get('state')=='pending' and isinstance(prev_id,str) and re.fullmatch(r'monitor-[0-9a-f]{28}-[0-9]+',prev_id):
        atomic_json(root/'action-inbox'/(prev_id+'.json'),{
            'schema':1,'id':prev_id,'app':app,'title':'','url':'','state':'resolved',
        })
        atomic_json(cursor,{'state':'resolved'})
        return True
    return False

def build_wrapper(root,app,target=''):
    base=root/'monitor-configs'/app
    base.mkdir(parents=True,exist_ok=True)
    wrapper=base/'hearth-hook.cmd'
    argv=(sys.executable,str(Path(__file__).resolve()),'--root',str(root),'hook',app)
    if target: argv+=('--target',target)
    # Windows batch percent expansion must be escaped even inside quotes.
    if any(any(c in piece for c in '"\r\n') for piece in argv): raise ValueError('Invalid install path')
    wrapper.write_text('@echo off\nsetlocal DisableDelayedExpansion\n'+' '.join('"'+p.replace('%','%%')+'"' for p in argv)+'\nexit /b 0\n',encoding='utf-8')
    return base,'"' + str(wrapper) + '"'

def prepare(root,app,target=''):
    app=normalize(app)
    if app not in APPS: raise ValueError('未知应用。可选：'+', '.join(v[0] for v in APPS.values()))
    if app == 'ollama':
        return {'app': app, **importlib.import_module('hearth_monitor_ollama').probe(app, root, '')}
    base,command=build_wrapper(root,app,filtered_link(target))
    module=APPS[app][1]
    if module:
        result=importlib.import_module(module).probe(app,base,command)
    else:
        result={'status':'ready','reason':'PyTorch 通过训练脚本显式上报。本机只收收据，不监控任意进程。',
          'paths':[str(Path(__file__).with_name('hearth_pytorch_reporter.py'))]}
    result={'app':app,**dict(result)}
    atomic_json(base/'status.json',result)
    return result

def pi_command(result):
    if result.get('app') != 'pi' or result.get('status') != 'ready':
        raise ValueError('Pi scoped session unavailable')
    paths = [Path(result[k]) for k in ('node', 'entry', 'extension')]
    if not all(x.is_absolute() and x.is_file() for x in paths):
        raise ValueError('Pi launcher or extension missing')
    node, entry, extension = map(str, paths)
    return [node, entry, '--no-extensions', '--extension', extension, '--name', 'Hearth #22 Pi']

def launch_verified(root,result,target=''):
    if result.get('app') == 'dsh' and result.get('status') == 'ready' and result.get('launchable') and os.name == 'nt':
        import subprocess
        helper=Path(__file__).with_name('hearth_monitor_dsh.py').resolve()
        if not helper.is_file():
            raise ValueError('DSH launcher missing')
        return subprocess.Popen([sys.executable, str(helper), '--root', str(root)],
                                creationflags=subprocess.CREATE_NEW_CONSOLE).pid
    if result.get('app') == 'pi' and result.get('launchable') and os.name == 'nt':
        import subprocess
        from uuid import uuid4
        folder = root / 'monitor-configs' / 'pi' / 'workspace'
        folder.mkdir(parents=True, exist_ok=True)
        env = {**os.environ, 'HEARTH_PI_RECEIPT_ROOT': str(root),
               'HEARTH_PI_TASK_URL': filtered_link(target)}
        local=os.environ.get('LOCALAPPDATA')
        terminal=Path(local)/'Microsoft'/'WindowsApps'/'wt.exe' if local else None
        if terminal and terminal.exists():
            key=uuid4().hex
            ticket=root/'pi-windows'/(key+'.json')
            atomic_json(ticket,{'key':key,'url':env['HEARTH_PI_TASK_URL']})
            argv=[str(terminal),'-w','new','new-tab','--title','Hearth Pi '+key,
                  '--suppressApplicationTitle','--startingDirectory',str(folder),
                  sys.executable,str(Path(__file__).resolve()),'--root',str(root),'pi-session',key]
            try:
                return subprocess.Popen(argv,cwd=folder,creationflags=subprocess.CREATE_NO_WINDOW).pid
            except OSError:
                ticket.unlink(missing_ok=True)
        return subprocess.Popen(pi_command(result), cwd=folder, env=env,
                                creationflags=subprocess.CREATE_NEW_CONSOLE).pid
    if result.get('app') != 'claude-code' or result.get('status') != 'ready' or not result.get('launchable') or os.name != 'nt':
        raise ValueError('这款应用只有探针或配置模板，没有可直接启动的监控会话。')
    import subprocess
    exe=Path(result['paths']['executable'])
    settings=Path(result['paths']['settings'])
    folder=(root/'monitor-configs'/'claude-code').resolve()
    if not exe.is_absolute() or exe.suffix.lower() != '.exe' or not exe.is_file() or not settings.is_file() or not settings.resolve().is_relative_to(folder):
        raise ValueError('启动文件不存在或不在本次生成的目录。')
    workspace=folder/'workspace'
    workspace.mkdir(parents=True,exist_ok=True)
    if not workspace.resolve().is_relative_to(folder):
        raise ValueError('工作区不在监听目录。')
    return subprocess.Popen([str(exe), '--settings', str(settings)], cwd=workspace,
                            creationflags=subprocess.CREATE_NEW_CONSOLE).pid

def gui(root):
    import tkinter as tk
    from tkinter import ttk
    if os.name=='nt':
        import ctypes
        ctypes.windll.kernel32.FreeConsole()
    w=tk.Tk();w.title('Hearth #22 · 本机监控')
    w.geometry('655x463')
    f=ttk.Frame(w,padding=16);f.pack(fill='both',expand=True)
    ttk.Label(f,text='输入 App 名，启动对应的检查与适配脚本').pack(anchor='w')
    combo=ttk.Combobox(f,values=[v[0] for v in APPS.values()]);combo.pack(fill='x',pady=(5,8));combo.focus()
    ttk.Label(f,text='可选：该任务的 ChatGPT / Flow HTTPS 链接（没有链接就从原应用手动返回）').pack(anchor='w')
    link=ttk.Entry(f);link.pack(fill='x',pady=(4,10))
    btn=ttk.Button(f,text='启动检查 / 准备监控');btn.pack(anchor='w')
    previous={}
    launch=ttk.Button(f,text='打开带监听的新会话');launch.pack(anchor='w',pady=3);launch.state(['disabled'])
    result=tk.Text(f,wrap='word',height=16,padx=8,pady=6);result.pack(fill='both',expand=True,pady=(10,0))
    mailbox=__import__('queue').Queue()
    def show(message):
        result.delete('1.0','end');result.insert('1.0',message)
    def poll():
        if not mailbox.empty():
            message, row=mailbox.get()
            show(message);btn.state(['!disabled'])
            previous.clear();previous.update(row)
            if row.get('status')=='ready' and (row.get('app')=='claude-code' or row.get('launchable')): launch.state(['!disabled'])
        w.after(100,poll)
    def start(*_):
        if btn.instate(['disabled']): return
        app,target=combo.get(),link.get()
        btn.state(['disabled']);launch.state(['disabled']);show('正在检查。本机应用的全局配置不会修改。')
        def work():
            row={}
            try: row=prepare(root,app,target);out=json.dumps(row,ensure_ascii=False,indent=2)
            except Exception as exc: out=str(exc)
            mailbox.put((out,row))
        threading.Thread(target=work,daemon=True).start()
    def open_session():
        try:
            launch_verified(root,previous,link.get())
            result.insert('end','\n\n已请求打开新会话，未发送提示词。')
        except Exception as exc: result.insert('end','\n'+str(exc))
    launch.configure(command=open_session)
    btn.configure(command=start);combo.bind('<Return>',start);poll();w.mainloop()

def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,default=default_root())
    sub=p.add_subparsers(dest='command')
    prep=sub.add_parser('start');prep.add_argument('app');prep.add_argument('--target',default='');prep.add_argument('--launch',action='store_true')
    hook=sub.add_parser('hook');hook.add_argument('app',choices=APPS);hook.add_argument('--target',default='')
    sub.add_parser('gui')
    sub.add_parser('dsh-connect')
    sub.add_parser('dsh-check')
    pi_session=sub.add_parser('pi-session')
    pi_session.add_argument('key')
    args=p.parse_args(argv)
    root=args.root.resolve()
    if args.command in ('dsh-connect','dsh-check'):
        from hearth_monitor_dsh import connect_normal
        try:
            status=connect_normal(show_browser=args.command=='dsh-connect', allow_launch=args.command=='dsh-connect')
        except (OSError, ValueError):
            status='unavailable'
        print(status)
        return 0
    if args.command=='pi-session':
        import subprocess
        if not re.fullmatch(r'[0-9a-f]{32}',args.key):
            return 2
        ticket=root/'pi-windows'/(args.key+'.json')
        try:
            with ticket.open(encoding='utf-8') as f:
                info=json.load(f)
            if info.get('key')!=args.key:
                return 2
            detected=prepare(root,'pi')
            env={**os.environ,'HEARTH_PI_RECEIPT_ROOT':str(root),
                 'HEARTH_PI_WINDOW_KEY':args.key,'HEARTH_PI_TASK_URL':filtered_link(info.get('url'))}
            return subprocess.call(pi_command(detected),env=env)
        except (OSError,ValueError):
            return 2
        finally:
            try: ticket.unlink(missing_ok=True)
            except OSError: pass
    if args.command=='hook':
        try:
            data=sys.stdin.buffer.read(MAX_HOOK+1)
            if len(data)<=MAX_HOOK: bridge(root,args.app,json.loads(data),args.target)
        except Exception: pass
        return 0
    if args.command=='start':
        try:
            result=prepare(root,args.app,args.target)
            if args.launch and args.app=='opencode-cli':
                from hearth_monitor_opencode import launch
                result['connection'],result['started_pid']=launch(root)
            elif args.launch: result['started_pid']=launch_verified(root,result,args.target)
            print(json.dumps(result,ensure_ascii=False,indent=2))
            return 0
        except Exception as exc:
            print(str(exc),file=sys.stderr)
            return 2
    gui(root)
    return 0

if __name__=='__main__':
    raise SystemExit(main())
