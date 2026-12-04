// 主客厅视图：主厅（带返场镜头）+ 屋顶跑酷（rooftop-run-chimney-return）。
import { useReducedMotion } from 'motion/react';
import { RETURN_MS } from '../../engine/characters/scripts';
import { useEngineCommands, useEngineSnapshot, usePerformanceElapsed } from '../../react/engine-context';
import { RooftopRun } from '../rooftop/RooftopRun';
import { ChimneyReturnScreenLayer, ReturnBackdrop, returnCameraTransform } from './ChimneyReturn';
import { returnFrame, returnOutcome, RETURN_PIVOT, type ReturnFrame } from './chimney-return';
import { MainHearthRoom } from './MainHearthRoom';

/** 当前演出若以屋顶返场开头且还在返场段内，给出这一刻的返场画面。 */
export function useReturnFrame(): ReturnFrame | null {
  const snap = useEngineSnapshot();
  const elapsed = usePerformanceElapsed();
  const reduce = useReducedMotion() === true;
  const cur = snap.current;
  const kind = cur?.script.withReturn;
  // 开发模式逐帧核对：window.__hearthReturnScrub = 毫秒数（只在返场演出进行中生效，生产构建没有这段）
  const scrub =
    import.meta.env.DEV && typeof window !== 'undefined'
      ? (window as unknown as { __hearthReturnScrub?: unknown }).__hearthReturnScrub
      : undefined;
  const ms = typeof scrub === 'number' ? scrub : elapsed;
  if (!cur || !kind || ms >= RETURN_MS) return null;
  // 减弱动态效果或专注期间：不翻整屏
  const variant = reduce || snap.pomodoro.mode === 'focus' ? 'calm' : 'flip';
  return returnFrame(ms, variant, returnOutcome(cur.record.event.type, kind));
}

export function MainView() {
  const snap = useEngineSnapshot();
  const cmd = useEngineCommands();
  const frame = useReturnFrame();
  const x = snap.excursion;
  const liveDown = snap.connection.mode === 'LIVE' && snap.connection.live.status === 'disconnected';
  return (
    <div className="absolute inset-0 overflow-hidden" data-main-view data-returning={frame ? frame.variant : undefined}>
      {frame?.backdrop && <ReturnBackdrop />}
      <div
        className="absolute inset-0"
        style={{
          transform: returnCameraTransform(frame),
          transformOrigin: `${RETURN_PIVOT.x}px ${RETURN_PIVOT.y}px`,
          willChange: frame ? 'transform' : undefined,
        }}
      >
        <MainHearthRoom returnFrame={frame} />
      </div>
      {frame && <ChimneyReturnScreenLayer frame={frame} />}
      {x && (
        <RooftopRun
          key={x.id}
          excursion={x}
          active={snap.rooftopActive}
          current={snap.current}
          liveDown={liveDown}
          onArrived={(id) => cmd.completeExcursionReturn(id)}
        />
      )}
    </div>
  );
}
