import { Component, type ReactNode } from 'react';
import { useWords } from '../i18n/index.ts';
import { Button } from '../ui/kit.tsx';

/** If something breaks in spite of everything, an empty page would be the worst answer. The game itself lives on the server. */
export class Safety extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render(): ReactNode {
    return this.state.broken ? <Broken /> : this.props.children;
  }
}

function Broken() {
  const t = useWords();
  return (
    <main className="pause sorry">
      <p>{t.common.broken}</p>
      <Button tone="green" icon="restart" onClick={() => location.reload()}>
        {t.common.reload}
      </Button>
    </main>
  );
}
