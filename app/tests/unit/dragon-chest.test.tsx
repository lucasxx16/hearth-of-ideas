import { describe, expect, it } from 'vitest';
import { ASSET_SOURCES } from '../../src/assets/asset-sources';
import { ARCHIVE } from '../../src/assets/layout';
import { SCENE_LAYER_SLOTS } from '../../src/assets/state-bindings';
import {
  CHEST_INITIAL,
  CHEST_MEDIA_URLS,
  CHEST_OPEN_UI_TRIGGER_SEC,
  notifyChestCloseEnded,
  notifyChestMediaError,
  notifyChestOpenEnded,
  notifyChestOpenProgress,
  releaseChestToScroll,
  requestCloseChest,
  requestOpenChest,
  resetChestCycle,
} from '../../src/engine/characters/chest-cycle';
import { DRAGON_ROLL_VIDEO_URLS, dragonPose, SCROLL_RETURN_VIDEO_URL } from '../../src/engine/characters/dragon';

describe('档案室雕花宝箱（小肥龙＋宝箱联合透明层）状态机与资源约束', () => {
  it('宝箱叠层使用独立房间坐标等比变换，不挪用左卷轴筐 (530,352) 锚点，且三张底图均已登记', () => {
    expect(ARCHIVE.chestOverlay).toStrictEqual({ x: 966, y: 433, w: 639, h: 359, scale: 0.499 });
    expect({ x: ARCHIVE.chestOverlay.x, y: ARCHIVE.chestOverlay.y }).not.toStrictEqual({
      x: ARCHIVE.scrollOverlay.x,
      y: ARCHIVE.scrollOverlay.y,
    });
    expect(ASSET_SOURCES['src.room.archive_no_chest'].path).toBe('public/assets/rooms/archive-no-chest.png');
    expect(ASSET_SOURCES['src.dragon.chest_open_end'].path).toBe('public/assets/characters/dragon/chest/open-end.png');
    expect(ASSET_SOURCES['src.dragon.chest_close_end'].path).toBe('public/assets/characters/dragon/chest/close-end.png');
    expect(SCENE_LAYER_SLOTS.some((s) => s.slotId === 'slot.scene.archive.base-no-chest')).toBe(true);
    expect(CHEST_MEDIA_URLS.openVideo.endsWith('.webm')).toBe(true);
    expect(CHEST_MEDIA_URLS.closeVideo.endsWith('.webm')).toBe(true);
  });

  it('开箱在 3.875s（第 94 帧）只触发一次 UI 弹出，播完停在 open_hold，关闭整个宝箱才播关箱并保持 closed_hold', () => {
    const o1 = requestOpenChest(CHEST_INITIAL, { reducedMotion: false });
    expect(o1.changed).toBe(true);
    expect(o1.openUiNow).toBe(false);
    expect(o1.state.phase).toBe('opening');
    const tok1 = o1.state.token;

    // 重复点击不重置、不卡死
    const dup = requestOpenChest(o1.state, { reducedMotion: false });
    expect(dup.changed).toBe(false);
    expect(dup.state).toBe(o1.state);

    // 3.875s 前不弹 UI
    const early = notifyChestOpenProgress(o1.state, tok1, 3.8);
    expect(early.shouldOpenUi).toBe(false);
    expect(early.state.uiTriggered).toBe(false);

    // 到达 3.875s 触发一次
    const at94 = notifyChestOpenProgress(o1.state, tok1, CHEST_OPEN_UI_TRIGGER_SEC);
    expect(at94.shouldOpenUi).toBe(true);
    expect(at94.state.uiTriggered).toBe(true);

    // 后续进度与 ended 绝不重复触发
    const after94 = notifyChestOpenProgress(at94.state, tok1, 4.458);
    expect(after94.shouldOpenUi).toBe(false);
    const ended = notifyChestOpenEnded(at94.state, tok1);
    expect(ended.shouldOpenUi).toBe(false);
    expect(ended.state.phase).toBe('open_hold');

    // 在 open_hold 时再次点击不重播开箱视频，直接维持打开 UI
    const reclick = requestOpenChest(ended.state, { reducedMotion: false });
    expect(reclick.changed).toBe(false);
    expect(reclick.openUiNow).toBe(true);
    expect(reclick.state.phase).toBe('open_hold');

    // 关闭整个宝箱目录 → 播关箱 → 末帧定格尾尖搭盖 (closed_hold)
    const closing = requestCloseChest(ended.state, { reducedMotion: false });
    expect(closing.phase).toBe('closing');
    expect(closing.token).toBeGreaterThan(tok1);

    // 关箱过程中重复点击不打断
    expect(requestOpenChest(closing, { reducedMotion: false }).changed).toBe(false);
    expect(notifyChestCloseEnded(closing, tok1)).toBe(closing); // 旧 token 忽略

    const closedHold = notifyChestCloseEnded(closing, closing.token);
    expect(closedHold.phase).toBe('closed_hold');

    // 从 closed_hold 再次点击宝箱可以流畅再次开箱
    const o2 = requestOpenChest(closedHold, { reducedMotion: false });
    expect(o2.changed).toBe(true);
    expect(o2.state.phase).toBe('opening');
  });

  it('切房间中止、加载失败回退与 reduced-motion 静态回退均不阻断查档', () => {
    const o1 = requestOpenChest(CHEST_INITIAL, { reducedMotion: false });
    const tok1 = o1.state.token;

    // 切房间重置后，旧视频回调全部作废
    const afterLeave = resetChestCycle(o1.state);
    expect(afterLeave.phase).toBe('idle');
    expect(notifyChestOpenProgress(afterLeave, tok1, 4.0).shouldOpenUi).toBe(false);
    expect(notifyChestOpenEnded(afterLeave, tok1).shouldOpenUi).toBe(false);

    // 视频加载/播放失败：立即放行打开宝箱 UI 并回退到 idle，不卡死
    const o2 = requestOpenChest(afterLeave, { reducedMotion: false });
    const err = notifyChestMediaError(o2.state, o2.state.token);
    expect(err.openUiNow).toBe(true);
    expect(err.state.phase).toBe('idle');

    // prefers-reduced-motion：直接定格开箱末帧并立即弹 UI，关箱直接定格闭箱末帧
    const rmOpen = requestOpenChest(CHEST_INITIAL, { reducedMotion: true });
    expect(rmOpen.state.phase).toBe('open_hold');
    expect(rmOpen.openUiNow).toBe(true);
    const rmClose = requestCloseChest(rmOpen.state, { reducedMotion: true });
    expect(rmClose.phase).toBe('closed_hold');

    // 切去左卷轴筐交互时干净释放宝箱叠层
    const released = releaseChestToScroll(rmClose);
    expect(released.phase).toBe('idle');
  });

  it('若浏览器跳过 3.875s 进度事件直接触发 ended，仍兜底弹一次 UI 并进入 open_hold', () => {
    const o1 = requestOpenChest(CHEST_INITIAL, { reducedMotion: false });
    const ended = notifyChestOpenEnded(o1.state, o1.state.token);
    expect(ended.shouldOpenUi).toBe(true);
    expect(ended.state.phase).toBe('open_hold');
  });

  it('左筐归卷叠层与床上左右翻滚叠层已校准独立坐标且交互状态映射到正确姿态', () => {
    expect(ARCHIVE.scrollReturnOverlay).toStrictEqual({ x: 440, y: 260, w: 960, h: 540, scale: 0.75 });
    expect(ARCHIVE.rollOverlay).toStrictEqual({
      sourceW: 1280,
      sourceH: 720,
      left: { x: 470, y: 148, scale: 0.84 },
      right: { x: 856, y: 256, scale: 0.63 },
    });
    expect(SCROLL_RETURN_VIDEO_URL).toBe('/assets/characters/dragon/scroll-return/return.webm');
    expect(DRAGON_ROLL_VIDEO_URLS.left).toBe('/assets/characters/dragon/roll/roll-left.webm');
    expect(DRAGON_ROLL_VIDEO_URLS.right).toBe('/assets/characters/dragon/roll/roll-right.webm');
    expect(dragonPose('archive', 'closing_scroll').state).toBe('dragon.read');
    expect(dragonPose('archive', 'returning_scroll').state).toBe('dragon.read_hold');
    expect(dragonPose('archive', 'idle').state).toBe('dragon.doze');
    expect(dragonPose('archive', 'waking_for_scroll').state).toBe('dragon.awake');
    expect(dragonPose('archive', 'settled').state).toBe('dragon.awake');
    expect(dragonPose('archive', 'rolling_right').state).toBe('dragon.awake');
    expect(dragonPose('archive', 'rolling_left').state).toBe('dragon.awake');
  });
});
