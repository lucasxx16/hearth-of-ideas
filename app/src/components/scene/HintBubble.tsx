import { useI18n } from '../../i18n/I18nProvider';
import type { Hint } from '../ui-state';
import { Z } from './characters';

/** 点击空热点时的短暂说明（不是通知，不遮挡主场景）。 */
export function HintBubble(props: { hint: Hint }) {
  const { t } = useI18n();
  return (
    <div
      key={props.hint.id}
      className="parchment pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-xl px-4 py-2 text-[22px]"
      style={{ left: props.hint.x, top: props.hint.y - 6, zIndex: Z.hotspots + 1, animation: 'fade-in 160ms ease-out both' }}
    >
      {t(props.hint.textKey)}
    </div>
  );
}
