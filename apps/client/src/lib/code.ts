export const CODE_LENGTH = 6;

/**
 * The room code in whatever somebody pasted: a code, a link, or a whole message around either. The address of the site
 * may hold digits of its own, so a link counts before anything else.
 */
export function codeIn(text: string): string {
  const [, linked] = /\/join\/(\d{6})(?!\d)/.exec(text) ?? [];
  // Not with (?<!…): an iPhone 7 cannot read a program with that in it.
  const [, alone] = /(?:^|\D)(\d{3}[\s-]*\d{3})(?!\d)/.exec(text) ?? [];
  return (linked ?? alone ?? text).replace(/\D/g, '').slice(0, CODE_LENGTH);
}
