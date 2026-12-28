import { useState } from 'react';
import type { IngredientId } from '@dough/game-config';
import type { PlayerPublic, Stock } from '@dough/game-engine';
import { errorText, useWords } from '../../i18n/index.ts';
import { art } from '../../lib/art.ts';
import { Button, Face, Modal, Times } from '../../ui/kit.tsx';
import { act } from '../act.ts';
import { rivalsOf } from '../layout.ts';
import { useBusy, useRules, useView } from '../parts.tsx';
import { nameOf, openPanel, useTable } from '../store.ts';
import { useSecondsLeft } from '../Timer.tsx';

const size = (s: Stock) => Object.values(s).reduce((a, b) => a + b, 0);

/** One side of a deal, always from the point of view of whoever looks at it. `wanted` is what their customer waits for. */
function Goods({ title, stock, wanted = [] }: { title: string; stock: Stock; wanted?: IngredientId[] }) {
  const t = useWords();
  return (
    <div className="goods">
      <h3>{title}</h3>
      <div>
        {(Object.entries(stock) as [IngredientId, number][])
          .filter(([, n]) => n > 0)
          .map(([id, n]) => (
            <span key={id} className={`good ${wanted.includes(id) ? 'wanted' : ''}`}>
              <img src={art.ingredient(id)} alt={t.ingredients[id]} draggable={false} />
              <Times n={n} />
            </span>
          ))}
      </div>
    </div>
  );
}

function Shelf({ title, player, chosen, other, wanted = [], onChange }: { title: string; player: PlayerPublic; chosen: Stock; other: Stock; wanted?: IngredientId[]; onChange: (s: Stock) => void }) {
  const t = useWords();
  const rules = useRules();
  const list = rules.ingredients.map((i) => i.id).filter((id) => (player.stock[id] ?? 0) > 0);
  const set = (id: IngredientId, n: number) => {
    const { [id]: _old, ...rest } = chosen;
    onChange(n > 0 ? { ...rest, [id]: n } : rest);
  };
  return (
    <div className="trade-side">
      <h3>{title}</h3>
      {!list.length && <p className="empty">{t.trade.nothing}</p>}
      <div className="picks">
        {list.map((id) => {
          const n = chosen[id] ?? 0;
          const most = player.stock[id] ?? 0;
          return (
            <span key={id} className={`pick-item stepper ${n ? 'on' : ''} ${wanted.includes(id) ? 'wanted' : ''}`}>
              <button type="button" disabled={n >= most || (other[id] ?? 0) > 0} onClick={() => set(id, n + 1)}>
                <img src={art.ingredient(id)} alt={t.ingredients[id]} draggable={false} />
                <Times n={most} />
                {n > 0 && <b className="badge">{n}</b>}
              </button>
              {n > 0 && <Button icon="minus" className="less" aria-label={`${t.ingredients[id]} −1`} onClick={() => set(id, n - 1)} />}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function Trade({ partner }: { partner: string | undefined }) {
  const t = useWords();
  const view = useView();
  const { trade, legal } = view;
  /** The offer that is being answered with another one. */
  const [answering, setAnswering] = useState<number | null>(null);
  const rivals = rivalsOf(view.players, view.you);
  const me = view.players.find((p) => p.id === view.you)!;
  const [chosen, setChosen] = useState(() => partner ?? rivals.find((r) => size(r.stock) > 0)?.id ?? rivals[0]!.id);
  const [give, setGive] = useState<Stock>({});
  const [get, setGet] = useState<Stock>({});
  const ends = useTable((s) => s.tradeEndsAt);
  const seconds = useSecondsLeft(trade ? ends : null);
  const busy = useBusy();
  const { missing } = legal.orders.personal;

  if (trade && answering !== trade.id) {
    const other = view.players.find((p) => p.id === (trade.from === me.id ? trade.to : trade.from))!;
    const mine = trade.from === me.id ? { give: trade.give, get: trade.get } : { give: trade.get, get: trade.give };
    const asked = legal.trade.answer;
    const name = nameOf(other);
    return (
      <Modal title={asked ? (trade.counters ? t.trade.counters(name) : t.trade.offers(name)) : t.trade.waiting(name)} className="offer" {...(!asked && { onClose: () => openPanel(null) })}>
        <Face id={other.avatar} className="offer-face" />
        <Goods title={t.trade.give(name)} stock={mine.give} />
        <Goods title={t.trade.get(name)} stock={mine.get} wanted={missing} />
        <footer>
          {asked ? (
            <>
              <Button tone="green" icon="check" glow={!busy} disabled={busy} onClick={() => void act({ type: 'answer', accept: true })}>
                {t.trade.accept}
              </Button>
              {legal.trade.counter && (
                <Button
                  icon="trade"
                  onClick={() => {
                    setGive(mine.give);
                    setGet(mine.get);
                    setAnswering(trade.id);
                  }}
                >
                  {t.trade.counter}
                </Button>
              )}
              <Button tone="red" icon="close" disabled={busy} onClick={() => void act({ type: 'answer', accept: false })}>
                {t.trade.reject}
              </Button>
            </>
          ) : (
            legal.trade.cancel && (
              <Button icon="undo" disabled={busy} onClick={() => void act({ type: 'cancel-trade' })}>
                {t.trade.withdraw}
              </Button>
            )
          )}
          {seconds !== null && <small className="note">{seconds}</small>}
        </footer>
      </Modal>
    );
  }

  const rival = view.players.find((p) => p.id === (trade ? (trade.from === me.id ? trade.to : trade.from) : chosen))!;
  const ready = size(give) > 0 && size(get) > 0;
  const blocked = trade ? null : legal.trade.offer;
  const send = async () => {
    const done = await act(trade ? { type: 'counter', give, get } : { type: 'offer', to: rival.id, give, get });
    if (done) setAnswering(null);
  };
  return (
    <Modal title={trade ? t.trade.counter : t.trade.title} className="trade" onClose={() => (trade ? setAnswering(null) : openPanel(null))}>
      {!trade && (
        <div className="trade-with" role="radiogroup" aria-label={t.trade.withWhom}>
          {rivals.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={r.id === rival.id}
              onClick={() => {
                setChosen(r.id);
                setGet({});
              }}
            >
              <Face id={r.avatar} />
              <span>{nameOf(r)}</span>
            </button>
          ))}
        </div>
      )}
      <Shelf title={t.trade.give(nameOf(rival))} player={me} chosen={give} other={get} onChange={setGive} />
      <Shelf title={t.trade.get(nameOf(rival))} player={rival} chosen={get} other={give} wanted={missing} onChange={setGet} />
      <footer>
        {blocked && <p className="why">{errorText(blocked)}</p>}
        <Button tone="green" icon="trade" disabled={!ready || blocked !== null || busy} glow={ready && !blocked && !busy} onClick={() => void send()}>
          {t.trade.send}
        </Button>
      </footer>
    </Modal>
  );
}
