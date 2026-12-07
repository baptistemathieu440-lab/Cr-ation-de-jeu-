import type { ReactNode } from 'react';
import { sfx } from '../audio';
import { useStore, type Screen } from '../store';

export function Page({ title, children, back = 'menu', wide }: { title: string; children: ReactNode; back?: Screen; wide?: boolean }) {
  const go = useStore((s) => s.go);
  return (
    <div className="page">
      <div className={`card page-card ${wide ? 'wide' : ''}`}>
        <div className="page-head">
          <button
            className="btn ghost"
            onClick={() => {
              sfx('click');
              go(back);
            }}
          >
            ← Retour
          </button>
          <h2>{title}</h2>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Stars({ n, size = 22 }: { n: number; size?: number }) {
  return (
    <span className="stars" style={{ fontSize: size }}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < n ? 'on' : 'off'}>
          ★
        </span>
      ))}
    </span>
  );
}

export function ErrorBox() {
  const error = useStore((s) => s.error);
  return error ? <div className="error">⚠️ {error}</div> : null;
}

export function Difficulty({ d }: { d: number }) {
  return <span className="diff">{'🔥'.repeat(d)}</span>;
}
