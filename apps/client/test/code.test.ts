import { describe, expect, it } from 'vitest';
import { codeIn } from '../src/lib/code.ts';

describe('the room code in what somebody pastes', () => {
  it.each([
    ['the code', '482719'],
    ['the code with a gap', '482 719'],
    ['the code with a dash', ' 482-719\n'],
    ['the link', 'https://play.example/join/482719'],
    ['a link with digits in the address', 'https://doughdistrict.203-0-113-3.example/join/482719'],
    ['the whole message', 'בואו לשחק איתי ב־Dough District! https://doughdistrict.203-0-113-3.example/join/482719'],
    ['a message with the code', 'הקוד הוא 482719, מתחילים ב־20:30'],
    ['a link with something after it', 'https://play.example/join/482719?from=chat'],
  ])('%s', (_name, text) => expect(codeIn(text)).toBe('482719'));

  it('stays short when there is no code', () => {
    expect(codeIn('12')).toBe('12');
    expect(codeIn('שלום')).toBe('');
    expect(codeIn('050-123-4567')).toHaveLength(6);
  });
});
