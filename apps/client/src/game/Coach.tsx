import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWords } from '../i18n/index.ts';
import { setPrefs, usePrefs } from '../lib/prefs.ts';
import { useViewport } from '../lib/viewport.ts';
import { hintFor, type HintId } from './hints.ts';
import { place } from './fx.ts';
import { useView } from './parts.tsx';
import { useTable } from './store.ts';

const READ = 5200;

const finish = (id: HintId): void => {
  const { hints } = usePrefs.getState();
  if (hints !== 'off' && !hints.includes(id)) setPrefs({ hints: [...hints, id] });
};

/** Short explanations in the first game, next to the thing they are about. */
export function Coach() {
  const t = useWords();
  const view = useView();
  const viewport = useViewport();
  const hints = usePrefs((s) => s.hints);
  const quiet = useTable((s) => s.panel !== null || s.spot !== null || s.waiting || s.intro || s.dice.rolling || s.serving !== null);
  const hint = hints === 'off' || quiet ? null : hintFor(view, t, hints);
  const id = hint?.id ?? null;
  const bubble = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number; tip: number; above: boolean } | null>(null);
  const shown = useRef<HintId | null>(null);

  // A hint has done its work when it was visible for a moment, or when the player acted on it at once.
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => (shown.current = hint.id), 600);
    const reading = hint.reading ? setTimeout(() => finish(hint.id), READ) : undefined;
    return () => {
      clearTimeout(timer);
      clearTimeout(reading);
      const seen = shown.current === hint.id || useTable.getState().waiting;
      shown.current = null;
      if (seen && !hint.reading) finish(hint.id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useLayoutEffect(() => {
    const box = bubble.current;
    const target = hint && place(hint.at);
    if (!box || !target) return setSpot(null);
    const { width, height } = box.getBoundingClientRect();
    const above = target.top > viewport.height * 0.45;
    const middle = target.left + target.width / 2;
    const left = Math.min(viewport.width - viewport.right - width - 6, Math.max(viewport.left + 6, middle - width / 2));
    setSpot({ left, top: above ? Math.max(4, target.top - height - 14) : target.bottom + 14, tip: Math.min(width - 22, Math.max(22, middle - left)), above });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, hint?.text, viewport]);

  if (!hint) return null;
  return (
    <div ref={bubble} className={`coach ${spot?.above ? 'above' : 'below'}`} style={spot ? ({ left: spot.left, top: spot.top, '--tip': `${spot.tip}px` } as React.CSSProperties) : { visibility: 'hidden' }} role="note">
      <button type="button" className="coach-text" onClick={() => finish(hint.id)}>
        {hint.text}
      </button>
      <button type="button" className="coach-off" onClick={() => setPrefs({ hints: 'off' })}>
        {t.coach.skip}
      </button>
    </div>
  );
}
