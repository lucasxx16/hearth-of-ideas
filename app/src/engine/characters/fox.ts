import type { ConnectionMode, LiveState } from '../types';
import type { FoxState } from './states';

/**
 * 小z狐只由连接状态决定（Requirement 6.4、12.19）：
 * 仅当 Connection_Mode 为 LIVE 且 Live_Adapter 断线时挡在壁炉前；
 * null（IDLE · No source）及其他情况一律在旁边睡觉。演出与番茄钟都不影响它。
 */
export function foxPose(mode: ConnectionMode | null, live: Pick<LiveState, 'status'>): FoxState {
  return mode === 'LIVE' && live.status === 'disconnected' ? 'fox.guard_hearth' : 'fox.sleep_aside';
}
