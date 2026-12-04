// 小肥鱼出门与返程的纯规则（rooftop-run-chimney-return：Requirements 5.1、6.2、7.5）。
import type { EventType, ExcursionReturnKind } from './types';

/**
 * 一轮研究的结束事件 → 返程类型。只有研究确实中断（失败、被登录或验证码拦截）才演 🗿；
 * 超时或状态不明不能证明中断，按正常返程空手回来。`system.disconnected` 不在表里：短暂掉线不提前收工。
 */
export const RETURN_KIND: Readonly<Partial<Record<EventType, ExcursionReturnKind>>> = {
  'research.completed': 'normal',
  'research.empty': 'normal',
  'research.unknown': 'normal',
  'research.failed': 'interrupted',
  'research.blocked': 'interrupted',
};

export function returnKindFor(type: EventType): ExcursionReturnKind | null {
  return RETURN_KIND[type] ?? null;
}

/** 她回家时手里有没有稿子：只有 research.completed 带手稿（"没搜到就空手回来"）。 */
export function returnCarriesManuscript(type: EventType): boolean {
  return type === 'research.completed';
}

/** 只能在屋里看的演出：小肥鱼在屋顶时暂时切回主厅演完，避免在看不见的地方消耗演出。 */
export function isHallOnly(type: EventType): boolean {
  return type.startsWith('review.') || type.startsWith('compliance.');
}

/** 渲染层始终不回调时，返程最多等这么久，保证队列前进（design D3、R3）。 */
export const RETURN_DEADLINE_MS: Readonly<Record<ExcursionReturnKind, number>> = {
  normal: 16_000,
  interrupted: 10_000,
};
