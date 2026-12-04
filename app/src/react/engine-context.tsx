import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { EngineSnapshot, HearthEngine, HearthEngineCommands } from '../engine/engine';

const EngineContext = createContext<HearthEngine | null>(null);

export function EngineProvider(props: { engine: HearthEngine; children: ReactNode }) {
  return <EngineContext.Provider value={props.engine}>{props.children}</EngineContext.Provider>;
}

function useEngineInstance(): HearthEngine {
  const e = useContext(EngineContext);
  if (!e) throw new Error('EngineProvider missing');
  return e;
}

/** 组件只通过快照读取引擎状态，不直接读写存储（design：依赖规则）。 */
export function useEngineSnapshot(): EngineSnapshot {
  const e = useEngineInstance();
  return useSyncExternalStore(e.subscribe, e.getSnapshot, e.getSnapshot);
}

export function useEngineCommands(): HearthEngineCommands {
  return useEngineInstance();
}

/** 引擎时钟的当前时刻，按 intervalMs 刷新（倒计时、提示淡出、重连倒计时）。 */
export function useNow(intervalMs = 250): number {
  const e = useEngineInstance();
  const [now, setNow] = useState(() => e.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(e.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [e, intervalMs]);
  return now;
}

/** 演出时间轴：有演出时每帧刷新，返回已播放的毫秒数。 */
export function usePerformanceElapsed(): number {
  const e = useEngineInstance();
  const snap = useEngineSnapshot();
  const cur = snap.current;
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!cur) {
      setElapsed(0);
      return;
    }
    let raf = 0;
    const loop = () => {
      setElapsed(Math.max(0, e.now() - cur.startedAt));
      raf = window.requestAnimationFrame(loop);
    };
    loop();
    return () => window.cancelAnimationFrame(raf);
  }, [e, cur]);
  return elapsed;
}
