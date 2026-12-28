import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { useEffect, useEffectEvent, useRef } from 'react';
import { art } from '../lib/art.ts';
import { play } from '../lib/audio.ts';
import { useWords } from '../i18n/index.ts';
import { Icon, type IconName } from './Icon.tsx';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: 'green' | 'cream' | 'orange' | 'red' | 'plain';
  icon?: IconName;
  /** A picture instead of a symbol. */
  picture?: string;
  /** Asks for attention: this is what most players want to do now. */
  glow?: boolean;
}

export function Button({ tone = 'cream', icon, picture, glow, className = '', children, onClick, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={`btn btn-${tone} ${glow ? 'glow' : ''} ${children ? '' : 'btn-icon'} ${className}`}
      onClick={(event) => {
        play('tap');
        onClick?.(event);
      }}
    >
      {picture && <img src={picture} alt="" draggable={false} />}
      {icon && <Icon name={icon} />}
      {children && <span className="btn-text">{children}</span>}
    </button>
  );
}

export interface Option<T> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  /** What a screen reader says when the label is only a number. */
  name?: string;
}

/** A few choices next to each other, of which one is chosen. */
export function Choice<T extends string | number | boolean>({ label, options, value, onChange, disabled }: { label: string; options: Option<T>[]; value: T; onChange: (value: T) => void; disabled?: boolean }) {
  const group = useRef<HTMLDivElement>(null);
  const move = (by: number) => {
    const at = options.findIndex((o) => o.value === value);
    const next = (at + by + options.length) % options.length;
    onChange(options[next]!.value);
    group.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };
  const forwards = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const backwards = forwards === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
  return (
    <div className="choice" role="radiogroup" aria-label={label} ref={group}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          aria-label={o.name}
          tabIndex={o.value === value ? 0 : -1}
          disabled={disabled}
          className="choice-item"
          onClick={() => {
            play('tap');
            onChange(o.value);
          }}
          onKeyDown={(e) => {
            if (e.key === forwards || e.key === 'ArrowDown') move(1);
            else if (e.key === backwards || e.key === 'ArrowUp') move(-1);
            else return;
            e.preventDefault();
          }}
        >
          {o.icon}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, value, onChange, disabled, icon }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean; icon?: IconName }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      disabled={disabled}
      className="switch"
      onClick={() => {
        play('tap');
        onChange(!value);
      }}
    >
      {icon && <Icon name={icon} />}
      <span className="switch-label">{label}</span>
      <span className="switch-track">
        <span className="switch-thumb">{value && <Icon name="check" />}</span>
      </span>
    </button>
  );
}

export const Coin = ({ n, className = '' }: { n: number; className?: string }) => (
  <span className={`coin ${className}`}>
    <img src={art.prop('coin')} alt="" draggable={false} />
    <b>{n}</b>
  </span>
);

/** An amount such as ×3, which reads the same way in both writing directions. */
export const Times = ({ n }: { n: number }) => <b dir="ltr">×{n}</b>;

export const Face = ({ id, happy, className = '' }: { id: string; happy?: boolean; className?: string }) => <img className={`face ${className}`} src={art.person(id, happy)} alt="" draggable={false} />;

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]';

interface ModalProps {
  title: string;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  /** Stays inside the title bar, opposite the close button. */
  aside?: ReactNode;
  style?: CSSProperties;
}

/** A window over the current screen. Keeps the keyboard inside while it is open and gives the focus back afterwards. */
export function Modal({ title, onClose, children, className = '', aside, style }: ModalProps) {
  const t = useWords();
  const box = useRef<HTMLDivElement>(null);
  const outside = useRef(false);
  const escape = useEffectEvent((e: KeyboardEvent) => {
    if (!onClose) return;
    e.stopPropagation();
    onClose();
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') escape(e);
      if (e.key !== 'Tab' || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      const [first, last] = [all[0], all.at(-1)];
      const outside = !box.current.contains(document.activeElement) || document.activeElement === box.current;
      if (e.shiftKey ? document.activeElement === first || outside : document.activeElement === last || outside) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener('keydown', keys, true);
    return () => {
      window.removeEventListener('keydown', keys, true);
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <div
      className="modal-back"
      onPointerDown={(e) => (outside.current = e.target === e.currentTarget)}
      // Not before the finger is up again: the rest of the tap would press what lies behind the window.
      onClick={(e) => outside.current && e.target === e.currentTarget && onClose?.()}
    >
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box} style={style}>
        <header className="modal-head">
          <div className="modal-aside">{aside}</div>
          <h2 className="plate">{title}</h2>
          {onClose ? <Button className="modal-close" tone="green" icon="close" aria-label={t.common.close} onClick={onClose} /> : <span />}
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
