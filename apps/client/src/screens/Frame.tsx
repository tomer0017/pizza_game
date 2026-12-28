import type { ReactNode } from 'react';
import { useWords } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { Button } from '../ui/kit.tsx';

/** A screen with a title plate over a sheet of paper, in front of the pizzeria. */
export function Frame({ title, onBack, children, className = '', props = ['tomatoes', 'parmesan'] }: { title: string; onBack: () => void; children: ReactNode; className?: string; props?: [string, string] }) {
  const t = useWords();
  return (
    <main className={`frame ${className}`}>
      <Button tone="green" className="frame-back" icon="back" aria-label={t.common.back} onClick={onBack} />
      <h1 className="plate frame-title">{title}</h1>
      <div className="frame-paper paper">{children}</div>
      <img className="frame-prop start" src={art.prop(props[0])} alt="" draggable={false} />
      <img className="frame-prop end" src={art.prop(props[1])} alt="" draggable={false} />
    </main>
  );
}
