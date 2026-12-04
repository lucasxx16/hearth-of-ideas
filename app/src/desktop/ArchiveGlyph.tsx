import type { ReactNode } from 'react';

export type ArchiveGlyphName='scroll'|'chest'|'flame'|'back'|'ledger'|'undo';
export function ArchiveGlyph({kind}:{kind:ArchiveGlyphName}) {
 const paths:Record<ArchiveGlyphName,ReactNode>={
  scroll:<><path d="M8 5h10a2.2 2.2 0 0 1 0 4h-2v8a2 2 0 0 1-2 2H7a2 2 0 0 0 0-4H5V7a2 2 0 0 1 3-2Z"/><path d="M9 10h4m-4 3h4m-5-8a2 2 0 0 1 0 4H5"/></>,
  chest:<><path d="M4 12h16v7H4zm0 0 1.6-5h12.8l1.6 5M8 7v5m8-5v5m-4 0v3"/><path d="M5 16h3m8 0h3"/></>,
  flame:<path d="M12 3c1 4.5 4.8 5.4 4.3 9 .9-.7 1.1-1.6 1.3-2.4 2.1 2.4 2.2 5.8.4 8a7.5 7.5 0 0 1-11 0c-2.3-2.4-2-6.8.8-9.6-.2 2.6.6 3.2 1.1 3.5C11 9 10.9 5.7 12 3Zm.4 10c-2.8 2.1-3.7 4.1-1.2 6.1 2.5.7 4.5-1.3 3.1-3.2-.8-.6-1.5-1.3-1.9-2.9Z"/>,
  ledger:<><path d="M5 4h13a1 1 0 0 1 1 1v14H6a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1Z M7 4v15M10 8h5m-5 4h5m-5 4h3"/></>,
  undo:<path d="m10 5-5 5 5 5M5 10h9a4 4 0 0 1 0 8h-2"/>,
  back:<path d="m11 6-6 6 6 6M5 12h14"/>,
 };
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]}</svg>;
}
export function ArchiveStars(){
 return <svg className="archive-edition-stars" viewBox="0 0 117 64" fill="none" aria-hidden="true">
   <path d="m10 44 20-21 21 13 21-12 30 12m-30-12 9-15" stroke="currentColor" strokeWidth=".8" strokeDasharray="2 3"/>
   <path d="m29 18 1 4 4 1-4 1-1 4-1-4-4-1 4-1zm43 0 1 4 4 1-4 1-1 4-1-4-4-1 4-1zm30 15 1 2 2 1-2 1-1 3-1-3-2-1 2-1z" fill="currentColor"/>
   <circle cx="11" cy="44" r="1.5" fill="currentColor"/><circle cx="51" cy="36" r="1.5" fill="currentColor"/><circle cx="81" cy="9" r="1.5" fill="currentColor"/>
 </svg>;
}
