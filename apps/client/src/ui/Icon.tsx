import type { ReactNode } from 'react';

const line = (d: string) => <path d={d} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />;
const solid = (d: string) => <path d={d} fill="currentColor" />;
const head = (x: number, y: number, r: number) => <circle cx={x} cy={y} r={r} fill="currentColor" />;

/** Our own small set of symbols, drawn on a grid of 24. */
const ICONS = {
  play: solid('M7 4.6c0-1.3 1.4-2.1 2.5-1.4l11 7.1c1 .7 1 2.1 0 2.8l-11 7.3c-1.1.7-2.5 0-2.5-1.4z'),
  back: line('M20 12H4.8M11 5l-7 7 7 7'),
  next: line('M4 12h15.2M13 5l7 7-7 7'),
  close: line('M6 6l12 12M18 6L6 18'),
  check: line('M4.8 12.6l4.8 4.8L19.4 7'),
  plus: line('M12 5v14M5 12h14'),
  minus: line('M5 12h14'),
  gear: (
    <>
      {solid(
        'M10.2 2h3.6l.6 2.7c.6.2 1.2.4 1.7.8l2.6-.9 1.8 3.1-2 1.9a7 7 0 0 1 0 2l2 1.9-1.8 3.1-2.6-.9c-.5.4-1.1.7-1.7.9l-.6 2.6h-3.6l-.6-2.6c-.6-.2-1.2-.5-1.7-.9l-2.6.9-1.8-3.1 2-1.9a7 7 0 0 1 0-2l-2-1.9 1.8-3.1 2.6.9c.5-.4 1.1-.6 1.7-.8zM12 7.6a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2z',
      )}
    </>
  ),
  person: (
    <>
      {head(12, 7.6, 4.4)}
      {solid('M3.6 20.4c0-4.6 3.7-7 8.4-7s8.4 2.4 8.4 7c0 .6-.4 1-1 1H4.6c-.6 0-1-.4-1-1z')}
    </>
  ),
  people: (
    <>
      {head(8.4, 8.2, 3.7)}
      {head(16.8, 9, 3)}
      {solid('M1.6 19.6c0-4 3-6.2 6.8-6.2s6.8 2.2 6.8 6.2c0 .5-.4.9-.9.9H2.5c-.5 0-.9-.4-.9-.9z')}
      {solid('M16.8 13.4c-.9 0-1.7.1-2.4.4 1.6 1.4 2.6 3.4 2.6 5.8 0 .3 0 .6-.1.9h4.8c.5 0 .8-.4.8-.9 0-3.8-2.3-6.2-5.7-6.2z')}
    </>
  ),
  'person-plus': (
    <>
      {head(9.4, 7.8, 4.2)}
      {solid('M1.6 20.2c0-4.4 3.4-6.7 7.8-6.7s7.8 2.3 7.8 6.7c0 .5-.4.9-1 .9H2.6c-.6 0-1-.4-1-.9z')}
      {line('M19.4 5v6M16.4 8h6')}
    </>
  ),
  link: line('M10 14a4.4 4.4 0 0 0 6.4.2l3-3a4.4 4.4 0 0 0-6.2-6.2l-1.4 1.3M14 10a4.4 4.4 0 0 0-6.4-.2l-3 3A4.4 4.4 0 0 0 10.800 19l1.4-1.3'),
  copy: (
    <>
      {line('M15.5 8V5.800A1.800 1.800 0 0 0 13.700 4H5.800A1.800 1.800 0 0 0 4 5.800v7.900a1.800 1.800 0 0 0 1.800 1.800H8')}
      <rect x="8.700" y="8.700" width="11.300" height="11.300" rx="2" fill="none" stroke="currentColor" strokeWidth="2.600" />
    </>
  ),
  chat: (
    <>
      {line('M12 3.800a8.200 8.200 0 0 0-7 12.400L3.800 20.200l4.100-1.100A8.200 8.200 0 1 0 12 3.800z')}
      {solid('M8.900 8.300c.4-.5 1-.4 1.200.1l.6 1.400c.1.3 0 .6-.2.8l-.4.500c.6 1.200 1.500 2 2.700 2.500l.6-.6c.2-.200.5-.300.8-.2l1.400.700c.4.200.5.700.2 1.100-.6.900-1.700 1.300-2.700 1-2.400-.7-4.200-2.500-4.900-4.900-.2-.8.100-1.800.7-2.400z')}
    </>
  ),
  trade: line('M4 9h13.500M13.800 4.800L18 9l-4.200 4.200M20 15.500H6.500M10.200 11.500L6 15.500l4.200 4.200'),
  bank: line('M4 12a8 8 0 0 1 13.700-5.600L20 8.600M20 4v4.600h-4.600M20 12a8 8 0 0 1-13.700 5.600L4 15.400M4 20v-4.600h4.600'),
  cards: (
    <>
      <rect x="3.200" y="6.600" width="10" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="2.400" transform="rotate(-10 8.200 13.600)" />
      <path d="M12.200 4.600l6.300-.4c1-.1 1.800.7 1.900 1.700l.6 10c.1 1-.7 1.800-1.700 1.900l-2.500.2" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13.400" r="7.600" fill="none" stroke="currentColor" strokeWidth="2.500" />
      {line('M12 9.400v4.200l2.600 1.700M9.600 2.600h4.800')}
    </>
  ),
  undo: line('M8.600 5L4 9.600l4.600 4.600M4.600 9.600h9.800a5 5 0 0 1 0 10H9.200'),
  restart: line('M19.600 12a7.600 7.600 0 1 1-2.300-5.400M19.800 3.600v4.600h-4.600'),
  menu: line('M4.500 6.500h15M4.500 12h15M4.500 17.500h15'),
  exit: line('M10 4H6.200A1.800 1.800 0 0 0 4.400 5.800v12.400A1.800 1.800 0 0 0 6.200 20H10M10 12h10M16.200 8l4 4-4 4'),
  sound: (
    <>
      {solid('M3.600 9.600v4.800c0 .6.4 1 1 1h2.800l4.300 3.600c.7.5 1.600.1 1.600-.8V5.800c0-.9-.9-1.300-1.600-.8L7.400 8.600H4.600c-.6 0-1 .4-1 1z')}
      {line('M16.600 9a4.300 4.300 0 0 1 0 6M19 6.400a8 8 0 0 1 0 11.200')}
    </>
  ),
  music: (
    <>
      {line('M9 17.600V5.800l10-2v11.800')}
      {head(6.600, 17.600, 2.700)}
      {head(16.600, 15.600, 2.700)}
    </>
  ),
  motion: line('M3.500 8h9M3.500 12.200h6M3.500 16.400h9M15 5.500l6 6.500-6 6.500'),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.600" fill="none" stroke="currentColor" strokeWidth="2.300" />
      <path d="M3.400 12h17.200M12 3.400c2.600 2.500 3.800 5.300 3.800 8.600s-1.200 6.100-3.800 8.600c-2.600-2.500-3.800-5.300-3.800-8.600S9.400 5.900 12 3.400z" fill="none" stroke="currentColor" strokeWidth="2.100" />
    </>
  ),
  expand: line('M4.500 9V4.500H9M15 4.500h4.500V9M19.500 15v4.500H15M9 19.500H4.500V15'),
  question: (
    <>
      {line('M8.400 9.200a3.700 3.700 0 1 1 5.600 3.200c-1.300.8-2 1.500-2 2.900')}
      {head(12, 19.200, 1.700)}
    </>
  ),
  block: (
    <>
      <circle cx="12" cy="12" r="8.200" fill="none" stroke="currentColor" strokeWidth="2.500" />
      {line('M6.300 6.300l11.400 11.400')}
    </>
  ),
  bot: (
    <>
      <path d="M7 8.200h10a2.800 2.800 0 0 1 2.800 2.800v5.400a2.800 2.800 0 0 1-2.800 2.800H7a2.800 2.800 0 0 1-2.800-2.800V11A2.800 2.800 0 0 1 7 8.200z" fill="none" stroke="currentColor" strokeWidth="2.400" />
      {line('M12 8V4.800')}
      {head(12, 3.900, 1.600)}
      {head(9, 13.600, 1.500)}
      {head(15, 13.600, 1.500)}
    </>
  ),
  crown: solid('M3.200 7.400c-.2-.9.8-1.500 1.500-1l3.700 2.900 2.700-4.700c.4-.7 1.400-.7 1.800 0l2.700 4.700 3.700-2.900c.7-.5 1.700.1 1.500 1l-2 10c-.1.700-.7 1.200-1.400 1.200H6.600c-.7 0-1.300-.5-1.400-1.200z'),
  mail: (
    <>
      <rect x="3.300" y="5.200" width="17.400" height="13.600" rx="2.200" fill="none" stroke="currentColor" strokeWidth="2.400" />
      {line('M4.200 7.200L12 13l7.800-5.800')}
    </>
  ),
  offline: line('M4 4l16 16M8.400 13.400a5.600 5.600 0 0 1 3.200-1.500M5 10a11 11 0 0 1 3.400-2.200M12 6.800a11 11 0 0 1 7 3.200M15.200 13.200c.200.100.300.200.400.300M12 18.200v.1'),
  paste: (
    <>
      {line('M8.200 5H6.400a1.800 1.800 0 0 0-1.800 1.800v11.700a1.800 1.800 0 0 0 1.800 1.800h11.200a1.800 1.800 0 0 0 1.800-1.800V6.800A1.800 1.800 0 0 0 17.600 5h-1.800')}
      <rect x="8.200" y="2.900" width="7.600" height="4.400" rx="1.400" fill="currentColor" />
    </>
  ),
  erase: line('M9 5.500h10.200c.7 0 1.300.6 1.300 1.300v10.400c0 .7-.6 1.300-1.300 1.300H9L3 12zM11.500 9.500l5 5M16.500 9.500l-5 5'),
  edit: line('M14.500 5.500l4 4M4.500 19.500l1-4.500L16 4.500a1.900 1.900 0 0 1 2.700 0l.8.8a1.900 1.900 0 0 1 0 2.700L9 18.500z'),
  door: line('M5 20.500h14M7 20.500V5.200c0-.9.700-1.700 1.700-1.700h6.600c1 0 1.700.8 1.700 1.700v15.300M13.500 12.300v.200'),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

/** Arrows that mean "back" and "onwards" point the other way in Hebrew. */
const MIRRORED = new Set<IconName>(['back', 'next', 'exit', 'undo']);

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg className={`icon ${MIRRORED.has(name) ? 'flip' : ''} ${className}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  );
}

/** The mark that Google asks for on its sign-in button. */
export const GoogleMark = () => (
  <svg className="icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#4285F4" d="M45.100 24.500c0-1.600-.1-3.100-.4-4.500H24v8.500h11.800c-.5 2.700-2.100 5-4.400 6.600v5.500h7.100c4.200-3.800 6.600-9.500 6.600-16.100z" />
    <path fill="#34A853" d="M24 46c5.900 0 10.900-2 14.500-5.400l-7.100-5.500c-2 1.300-4.500 2.100-7.400 2.100-5.700 0-10.500-3.900-12.300-9.100H4.300v5.700C7.900 41 15.400 46 24 46z" />
    <path fill="#FBBC05" d="M11.700 28.100a13.200 13.200 0 0 1 0-8.300v-5.700H4.300a22 22 0 0 0 0 19.700z" />
    <path fill="#EA4335" d="M24 10.700c3.200 0 6.100 1.100 8.400 3.300l6.300-6.300C34.900 4.100 29.900 2 24 2 15.400 2 7.900 7 4.300 14.100l7.400 5.700c1.800-5.200 6.600-9.100 12.300-9.100z" />
  </svg>
);
