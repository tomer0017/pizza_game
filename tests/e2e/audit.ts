import type { Page } from '@playwright/test';

/**
 * Looks at the finished page the way a careful tester would: is anything cut off, on top of something else, outside
 * the screen, too small to read or too small to press? Returns what is wrong in plain words.
 */
export function audit(page: Page, limits: { text?: number; target?: number } = {}): Promise<string[]> {
  return page.evaluate(
    ({ text: smallest, target }) => {
      const wrong: string[] = [];
      const [W, H] = [innerWidth, innerHeight];
      const root = document.scrollingElement!;
      if (root.scrollWidth > W + 1 || root.scrollHeight > H + 1) wrong.push(`the page scrolls: ${root.scrollWidth}×${root.scrollHeight} in ${W}×${H}`);

      const name = (e: Element) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}`;
      const path = (e: Element) => [e.parentElement?.parentElement, e.parentElement, e].filter((x): x is HTMLElement => Boolean(x)).map(name).join(' > ');
      const visible = (e: Element) => {
        if (!(e as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        return !e.closest('.sr-only, .fx-layer, .confetti, .coach');
      };
      // With a window open only the window counts; the table behind it is dimmed.
      const top = [...document.querySelectorAll('.finish, .modal-back')].at(-1) ?? document.body;

      interface Words { element: HTMLElement; text: string; box: DOMRect }
      const words: Words[] = [];
      const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const element = node.parentElement!;
        const text = node.textContent!.trim();
        // Dots that show how likely a number is are a picture, not type.
        if (!text.replaceAll('•', '') || !visible(element)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const box of range.getClientRects()) if (box.width > 0.5) words.push({ element, text, box });
      }

      for (const { element, text, box } of words) {
        const size = Number.parseFloat(getComputedStyle(element).fontSize);
        // Three supplier numbers in one place of a rival's shelf are the one thing that may be smaller, and only on the
        // smallest phones; a tap on the rival shows them large.
        const limit = element.closest('.seat .cell .numbers') && W < 700 ? smallest * 0.86 : smallest;
        if (size < limit - 0.05) wrong.push(`"${text}" is only ${size.toFixed(1)} px high (${path(element)})`);
        // Inside something that scrolls, words may be out of sight for a moment.
        let scrolls = false;
        for (let up: HTMLElement | null = element; up && up !== document.documentElement; up = up.parentElement) {
          const style = getComputedStyle(up);
          const clips = /hidden|clip|auto|scroll/.test(style.overflowX + style.overflowY);
          if (!clips) continue;
          if (/auto|scroll/.test(style.overflowX + style.overflowY) && (up.scrollHeight > up.clientHeight + 1 || up.scrollWidth > up.clientWidth + 1)) {
            scrolls = true;
            break;
          }
          const b = up.getBoundingClientRect();
          // The line box is taller than the letters in it, so only a real cut counts.
          const slack = box.height * 0.22;
          if (box.left < b.left - 1.5 || box.right > b.right + 1.5 || box.top < b.top - slack || box.bottom > b.bottom + slack) {
            wrong.push(`"${text}" is cut off by ${name(up)} (${path(element)})`);
            break;
          }
        }
        if (!scrolls && (box.left < -0.5 || box.right > W + 0.5 || box.top < -0.5 || box.bottom > H + 0.5)) wrong.push(`"${text}" leaves the screen (${path(element)})`);
      }

      // Something else over a word. What does not take part in taps, such as a flying ingredient, is not found this way.
      const seeThrough = (e: Element) => {
        const { backgroundImage, backgroundColor } = getComputedStyle(e);
        return backgroundImage === 'none' && /^(transparent|rgba\(.*, 0\))$/.test(backgroundColor) && !e.matches('img, svg, svg *');
      };
      // Browsers round when they look for what lies at a point, Safari by more than a pixel where something is narrowed.
      // A neighbour that ends just beside the point covers nothing.
      const beside = (e: Element, x: number, y: number) => {
        const b = e.getBoundingClientRect();
        const gap = Math.max(b.left - x, x - b.right, b.top - y, y - b.bottom);
        return gap > 0 && gap < 2;
      };
      for (const { element, text, box } of words) {
        if (getComputedStyle(element).pointerEvents === 'none') continue;
        for (const [across, down] of [[0.5, 0.5], [0.5, 0.3], [0.5, 0.7], [0.1, 0.5], [0.9, 0.5]] as const) {
          const [x, y] = [box.left + box.width * across, box.top + box.height * down];
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const stack = document.elementsFromPoint(x, y);
          const own = stack.findIndex((e) => e === element || element.contains(e));
          const over = stack.slice(0, Math.max(0, own)).find((e) => !e.contains(element) && !seeThrough(e) && !beside(e, x, y));
          // The title bar of a window lies over whatever is scrolled below it.
          if (over && !(element.closest('.modal-body') && over.closest('.modal-head'))) wrong.push(`"${text}" is covered by ${name(over)} (${path(element)})`);
        }
      }

      // Words over other words.
      for (let i = 0; i < words.length; i++)
        for (let j = i + 1; j < words.length; j++) {
          const [a, b] = [words[i]!, words[j]!];
          if (a.element === b.element || a.element.contains(b.element) || b.element.contains(a.element)) continue;
          const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
          const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
          const lower = Math.min(a.box.height, b.box.height);
          if (wide > 2 && high > lower * 0.45) wrong.push(`"${a.text}" and "${b.text}" lie on top of each other (${path(a.element)} | ${path(b.element)})`);
        }

      for (const button of top.querySelectorAll<HTMLElement>('button, a[href], input, [role=button]')) {
        if (!visible(button) || (button as HTMLButtonElement).disabled) continue;
        const b = button.getBoundingClientRect();
        if (b.width < target || b.height < target) wrong.push(`${path(button)} is only ${b.width.toFixed(0)}×${b.height.toFixed(0)} px`);
        const scrolls = button.closest('.modal-body, .sheet, .hand-cards, .friend-list');
        if (!scrolls && (b.left < -1 || b.right > W + 1 || b.top < -1 || b.bottom > H + 1)) wrong.push(`${path(button)} leaves the screen`);
      }
      return [...new Set(wrong)];
    },
    { text: limits.text ?? 9, target: limits.target ?? 24 },
  );
}
