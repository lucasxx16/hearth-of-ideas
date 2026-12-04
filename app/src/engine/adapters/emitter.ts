import type { Scheduler, TimerHandle } from '../ports';

/**
 * 第一条立即发出，之后每 intervalMs 发出一条（Requirement 7.6）。返回取消函数。
 * intervalMs 也可以是函数：返回第 index 条发出之后、下一条之前的间隔（屋顶演示场景需要长短不一的间隔）。
 */
export function emitSequence<T>(
  items: readonly T[],
  intervalMs: number | ((index: number) => number),
  scheduler: Scheduler,
  emit: (item: T, index: number) => void,
  onDone: () => void,
): () => void {
  let index = 0;
  let timer: TimerHandle | null = null;
  let cancelled = false;

  const step = () => {
    timer = null;
    if (cancelled) return;
    if (index >= items.length) {
      onDone();
      return;
    }
    const item = items[index] as T;
    const i = index;
    index += 1;
    emit(item, i);
    if (cancelled) return;
    if (index >= items.length) {
      onDone();
      return;
    }
    timer = scheduler.setTimeout(step, typeof intervalMs === 'function' ? intervalMs(i) : intervalMs);
  };

  step();
  return () => {
    cancelled = true;
    if (timer !== null) scheduler.clearTimeout(timer);
    timer = null;
  };
}
