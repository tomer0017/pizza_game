import { create } from 'zustand';
import { errorText } from '../i18n/index.ts';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}
let last = 0;
export const useToasts = create<{ list: Toast[] }>(() => ({ list: [] }));

export function toast(text: string, tone: Toast['tone'] = 'info', ms = 3200): void {
  const { list } = useToasts.getState();
  // The same message twice in a row is shown once.
  if (list.at(-1)?.text === text) return;
  const id = ++last;
  useToasts.setState({ list: [...list.slice(-1), { id, text, tone }] });
  setTimeout(() => useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) })), ms);
}
export const toastError = (error: unknown): void => toast(errorText((error as { code?: string } | null)?.code ?? 'server-error'), 'bad');
