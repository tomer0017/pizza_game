import type { ReactNode } from 'react';
import { TURN_SECONDS, type RoomSettings } from '@dough/shared';
import { useWords } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import { Choice, Switch } from '../ui/kit.tsx';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <h2>{label}</h2>
      {children}
    </div>
  );
}

const People = ({ n }: { n: number }) => (
  <span className="people-icons" aria-hidden="true">
    {Array.from({ length: n }, (_, i) => (
      <Icon key={i} name="person" />
    ))}
  </span>
);

/**
 * Everything that can be decided about a game. A game against the computer needs fewer questions than a room.
 * What is given as children, usually the button that goes on, takes the last place of the grid.
 */
export function GameSettings({ value, onChange, solo = false, disabled = false, children }: { value: RoomSettings; onChange: (s: RoomSettings) => void; solo?: boolean; disabled?: boolean; children?: ReactNode }) {
  const t = useWords();
  const set = (change: Partial<RoomSettings>) => onChange({ ...value, ...change });
  const levels = (['easy', 'normal', 'hard'] as const).map((l) => ({ value: l, label: t.levels[l] }));
  return (
    <div className="settings-grid">
      {solo ? (
        <>
          <Field label={t.options.rivals}>
            <Choice label={t.options.rivals} disabled={disabled} value={value.seats} onChange={(seats) => set({ seats })} options={[2, 3, 4, 5].map((n) => ({ value: n, label: String(n - 1) }))} />
          </Field>
          <Field label={t.options.level}>
            <Choice label={t.options.level} disabled={disabled} value={value.botLevel} onChange={(botLevel) => set({ botLevel })} options={levels} />
          </Field>
        </>
      ) : (
        <Field label={t.options.players}>
          <Choice label={t.options.players} disabled={disabled} value={value.seats} onChange={(seats) => set({ seats })} options={[2, 3, 4, 5].map((n) => ({ value: n, label: String(n), icon: <People n={n} /> }))} />
        </Field>
      )}
      <Field label={t.options.edition}>
        <Choice
          label={t.options.edition}
          disabled={disabled}
          value={value.edition}
          onChange={(edition) => set({ edition })}
          options={[
            { value: 'classic', label: t.options.classic },
            { value: 'expanded', label: t.options.expanded },
          ]}
        />
      </Field>
      <Field label={t.options.timer}>
        <Choice label={t.options.timer} disabled={disabled} value={value.turnSeconds} onChange={(turnSeconds) => set({ turnSeconds })} options={[{ value: 0 as RoomSettings['turnSeconds'], label: t.options.noTimer }, ...TURN_SECONDS.map((n) => ({ value: n as RoomSettings['turnSeconds'], label: t.options.seconds(n) }))]} />
      </Field>
      {!solo && (
        <div className="field switches">
          <Switch label={t.options.bots} value={value.fillWithBots} disabled={disabled} onChange={(fillWithBots) => set({ fillWithBots })} />
          <Choice label={t.options.level} disabled={disabled} value={value.botLevel} onChange={(botLevel) => set({ botLevel })} options={levels} />
        </div>
      )}
      <div className={`field switches ${children ? '' : 'across'}`}>
        <Switch label={t.options.trading} value={value.trading} disabled={disabled} onChange={(trading) => set({ trading })} />
        <Switch label={t.options.scores} value={value.showScores} disabled={disabled} onChange={(showScores) => set({ showScores })} />
      </div>
      {children && <div className="settings-go">{children}</div>}
    </div>
  );
}
