export const SCHEMA_VERSION = 1;

/** 版本化持久化键（design：持久化键）。连接模式与场景不持久化。 */
export const PERSIST_KEYS = {
  archive: 'hearth.v1.archive',
  played: 'hearth.v1.played',
  queue: 'hearth.v1.queue',
  pending: 'hearth.v1.pending',
  pomodoro: 'hearth.v1.pomodoro',
  focusQuiet: 'hearth.v1.focusQuiet',
  lang: 'hearth.v1.lang',
  focusDaybook: 'hearth.v1.focusDaybook',
  syslog: 'hearth.v1.syslog',
} as const;

export type PersistKey = keyof typeof PERSIST_KEYS;

export const SYSLOG_LIMIT = 500;
