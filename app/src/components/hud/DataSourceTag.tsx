import type { DataSource } from '../../engine/types';

const STYLE: Record<DataSource, string> = {
  live: 'bg-[#2f9e5b] text-white border-[#1d6b3c]',
  replay: 'bg-[#6d5bd0] text-white border-[#47389a]',
  test: 'bg-[#f2b632] text-[#3a2816] border-[#a5760d]',
};

const LABEL: Record<DataSource, string> = { live: 'LIVE', replay: 'REPLAY', test: 'TEST' };

/** LIVE 绿、REPLAY 蓝紫、TEST 琥珀，文字始终可见，无需悬停（Requirement 5.7）。 */
export function DataSourceTag(props: { source: DataSource; className?: string; style?: React.CSSProperties }) {
  return (
    <span
      data-source-tag={props.source}
      style={props.style}
      className={`inline-flex items-center rounded border px-1.5 py-px font-mono text-[0.72em] font-bold tracking-wider ${STYLE[props.source]} ${props.className ?? ''}`}
    >
      {LABEL[props.source]}
    </span>
  );
}
