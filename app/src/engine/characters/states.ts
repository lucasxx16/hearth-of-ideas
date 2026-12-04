// 角色状态 ID 同时就是动作标识（actionId），素材绑定表以它为键（design：角色状态）。

export type CharacterId = 'fish' | 'penguin' | 'fox' | 'imp' | 'dragon' | 'grok' | 'claude';

export const FISH_STATES = [
  'fish.idle',
  'fish.leaving',
  'fish.batch_entrance',
  'fish.entrance_manuscript',
  'fish.entrance_empty_handed',
  'fish.handover',
  'fish.tap_pot',
  'fish.celebrate',
  'fish.searched_empty',
  'fish.blocked_gate',
  'fish.timed_out',
  /** 屋顶钻烟囱回来：主厅倒置、倒栽葱落地、扶锅站直、屋子回正（渲染层按时间轴专门绘制） */
  'fish.chimney_return',
  /** 返场之后：站在待机位，手持手稿（research.completed） */
  'fish.back_manuscript',
  /** 返场之后：空手站着，头顶一小团灰烟（research.failed） */
  'fish.back_empty_handed',
  /** 预留：舔草莓冰棍待机，没有素材，本轮不接入状态机 */
  'fish.idle_popsicle',
] as const;

export const PENGUIN_STATES = [
  'penguin.doze',
  'penguin.receive',
  'penguin.approve_shelve',
  'penguin.toss_burn',
  'penguin.stamp_return',
  'penguin.review_blocked',
] as const;

export const IMP_STATES = ['imp.doze', 'imp.license_risk', 'imp.no_conflict', 'imp.undetermined'] as const;

export const FOX_STATES = ['fox.sleep_aside', 'fox.guard_hearth'] as const;

export const DRAGON_STATES = [
  'dragon.doze',
  'dragon.awake',
  'dragon.pull_scroll',
  'dragon.read',
  'dragon.read_hold',
] as const;

export const GROK_STATES = ['grok.sleep'] as const;

export const CLAUDE_STATES = [
  'claude.reading',
  'claude.think',
  'claude.lower_book',
  'claude.opinion',
] as const;

export type FishState = (typeof FISH_STATES)[number];
export type PenguinState = (typeof PENGUIN_STATES)[number];
export type ImpState = (typeof IMP_STATES)[number];
export type FoxState = (typeof FOX_STATES)[number];
export type DragonState = (typeof DRAGON_STATES)[number];
export type GrokState = (typeof GROK_STATES)[number];
export type ClaudeState = (typeof CLAUDE_STATES)[number];
export type CharacterStateId = FishState | PenguinState | ImpState | FoxState | DragonState | GrokState | ClaudeState;

export const CHARACTER_STATES: Readonly<Record<CharacterId, readonly CharacterStateId[]>> = {
  fish: FISH_STATES,
  penguin: PENGUIN_STATES,
  fox: FOX_STATES,
  imp: IMP_STATES,
  dragon: DRAGON_STATES,
  grok: GROK_STATES,
  claude: CLAUDE_STATES,
};

export const ALL_CHARACTER_STATES: readonly CharacterStateId[] = [
  ...FISH_STATES,
  ...PENGUIN_STATES,
  ...IMP_STATES,
  ...FOX_STATES,
  ...DRAGON_STATES,
  ...GROK_STATES,
  ...CLAUDE_STATES,
];

export type PropId = 'paper.manuscript' | 'paper.stamped';

export type VfxId =
  | 'steam'
  | 'smoke'
  | 'sparkle'
  | 'burn'
  | 'stamp'
  | 'icon.empty'
  | 'icon.lock'
  | 'icon.hourglass'
  | 'icon.pause'
  | 'wavy.red'
  | 'seal.green'
  | 'icon.question';

/** 道具路径端点（房间坐标见 src/assets/layout.ts） */
export type RoomPointId = 'fish_hand' | 'penguin_lap' | 'bookshelf' | 'firebox';

/** 文案键（engine 只输出键，翻译由 i18n 完成） */
export type MessageKey = string;
