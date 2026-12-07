import { useEffect, useMemo, useRef, useState } from 'react';
import type { TaskType } from '../../shared/map';
import { sfx } from '../audio';
import { net } from '../net';
import { curMap, useStore } from '../store';

/** Mini-jeux des tâches : courts (5-15 s), jouables au doigt ou à la souris. */
export function TaskModal() {
  const task = useStore((s) => s.task);
  const role = useStore((s) => s.start?.role);
  if (task === null) return null;
  const st = curMap().stations[task];
  const close = () => useStore.setState({ task: null });
  const done = () => {
    if (role === 'patate') net.act({ t: 'task', station: task });
    else {
      sfx('ok');
      useStore.getState().toast('🍟 Bien joué… tu as fait semblant. Personne n’y a vu que du feu !');
    }
    setTimeout(close, 450);
  };
  return (
    <div className="overlay task-overlay" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="task-card" data-testid="task">
        <div className="task-head">
          <b>{st.name}</b>
          <button className="btn small ghost" onClick={close}>
            ✕
          </button>
        </div>
        <Game type={st.type} onDone={done} />
      </div>
    </div>
  );
}

function Game({ type, onDone }: { type: TaskType; onDone: () => void }) {
  switch (type) {
    case 'eplucher':
      return <Peel onDone={onDone} />;
    case 'crepe':
      return <Timing onDone={onDone} />;
    case 'tri':
      return <Order onDone={onDone} />;
    case 'remuer':
      return <Mash onDone={onDone} />;
    case 'coffre':
      return <Code onDone={onDone} />;
    case 'feux':
      return <Simon onDone={onDone} />;
  }
}

function Win({ text = 'Parfait !' }: { text?: string }) {
  return <div className="task-win">✅ {text}</div>;
}

/** Éplucher : toucher chaque morceau de peau */
function Peel({ onDone }: { onDone: () => void }) {
  const spots = useMemo(
    () =>
      Array.from({ length: 9 }, () => {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.75;
        return { x: 50 + Math.cos(a) * r * 36, y: 50 + Math.sin(a) * r * 26 };
      }),
    [],
  );
  const [left, setLeft] = useState(new Set(spots.map((_, i) => i)));
  return (
    <div className="tg">
      <p>Touche toutes les taches de peau pour éplucher la patate !</p>
      <div className="peel">
        <div className="peel-potato" />
        {spots.map((s, i) =>
          left.has(i) ? (
            <button
              key={i}
              className="peel-spot"
              style={{ left: `${s.x}%`, top: `${s.y}%` }}
              onPointerDown={() => {
                sfx('click');
                const n = new Set(left);
                n.delete(i);
                setLeft(n);
                if (!n.size) onDone();
              }}
            />
          ) : null,
        )}
        {!left.size && <Win />}
      </div>
    </div>
  );
}

/** Crêpe : appuyer quand le curseur est dans la zone verte, 3 fois */
function Timing({ onDone }: { onDone: () => void }) {
  const [hits, setHits] = useState(0);
  const [pos, setPos] = useState(0);
  const [zone, setZone] = useState(() => 30 + Math.random() * 45);
  const [flash, setFlash] = useState('');
  const t0 = useRef(performance.now());
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const t = (performance.now() - t0.current) / 1000;
      setPos(50 + Math.sin(t * (2.4 + hits * 0.6)) * 50);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [hits]);
  const press = () => {
    if (hits >= 3) return;
    if (Math.abs(pos - zone) <= 9) {
      sfx('ok');
      setFlash('ok');
      const h = hits + 1;
      setHits(h);
      setZone(15 + Math.random() * 70);
      if (h >= 3) onDone();
    } else {
      sfx('bad');
      setFlash('bad');
    }
    setTimeout(() => setFlash(''), 250);
  };
  return (
    <div className="tg">
      <p>Appuie sur HOP quand la spatule est dans la zone verte ({hits}/3)</p>
      <div className={`bar ${flash}`}>
        <div className="zone" style={{ left: `${zone - 9}%`, width: '18%' }} />
        <div className="cursor" style={{ left: `${pos}%` }}>
          🥞
        </div>
      </div>
      {hits >= 3 ? <Win text="Crêpes dorées !" /> : (
        <button className="btn big yellow" onPointerDown={press}>
          HOP !
        </button>
      )}
    </div>
  );
}

/** Ranger : toucher les objets dans l'ordre 1 → 5 */
function Order({ onDone }: { onDone: () => void }) {
  const items = useMemo(() => {
    const em = ['🥫', '🍴', '🧂', '🍯', '🥄', '🧈', '🫙', '🍽️'];
    const pick = [...em].sort(() => Math.random() - 0.5).slice(0, 5);
    return pick.map((e, i) => ({ e, n: i + 1 })).sort(() => Math.random() - 0.5);
  }, []);
  const [next, setNext] = useState(1);
  const [bad, setBad] = useState(-1);
  return (
    <div className="tg">
      <p>Range dans l’ordre : touche le 1, puis le 2… jusqu’au 5</p>
      <div className="order">
        {items.map((it) => (
          <button
            key={it.n}
            className={`order-it ${it.n < next ? 'done' : ''} ${bad === it.n ? 'bad' : ''}`}
            disabled={it.n < next}
            onPointerDown={() => {
              if (it.n === next) {
                sfx('click');
                setNext(next + 1);
                if (next === 5) onDone();
              } else {
                sfx('bad');
                setBad(it.n);
                setNext(1);
                setTimeout(() => setBad(-1), 300);
              }
            }}
          >
            <span>{it.e}</span>
            <b>{it.n}</b>
          </button>
        ))}
      </div>
      {next > 5 && <Win text="Tout est rangé !" />}
    </div>
  );
}

/** Remuer / frotter : alterner gauche-droite */
function Mash({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(0);
  const [side, setSide] = useState<'g' | 'd'>('g');
  const goal = 14;
  const hit = (s: 'g' | 'd') => {
    if (n >= goal || s !== side) return;
    sfx('step');
    setSide(s === 'g' ? 'd' : 'g');
    const v = n + 1;
    setN(v);
    if (v >= goal) onDone();
  };
  return (
    <div className="tg">
      <p>Alterne ⬅️ et ➡️ le plus vite possible !</p>
      <div className="mash-pot" style={{ transform: `rotate(${side === 'g' ? -8 : 8}deg)` }}>
        🍲
      </div>
      <div className="progress">
        <div style={{ width: `${(n / goal) * 100}%` }} />
      </div>
      {n >= goal ? <Win text="Bien remué !" /> : (
        <div className="row">
          <button className={`btn big ${side === 'g' ? 'yellow' : 'ghost'}`} onPointerDown={() => hit('g')}>
            ⬅️
          </button>
          <button className={`btn big ${side === 'd' ? 'yellow' : 'ghost'}`} onPointerDown={() => hit('d')}>
            ➡️
          </button>
        </div>
      )}
    </div>
  );
}

/** Coffre : recopier le code de 4 chiffres */
function Code({ onDone }: { onDone: () => void }) {
  const code = useMemo(() => String(Math.floor(1000 + Math.random() * 9000)), []);
  const [v, setV] = useState('');
  const [ok, setOk] = useState(false);
  const press = (d: string) => {
    if (ok) return;
    sfx('click');
    const n = (v + d).slice(0, 4);
    setV(n);
    if (n.length === 4) {
      if (n === code) {
        setOk(true);
        onDone();
      } else {
        sfx('bad');
        setTimeout(() => setV(''), 300);
      }
    }
  };
  return (
    <div className="tg">
      <div className="code-row">
        <div className="postit">
          Code secret
          <b>{code}</b>
        </div>
        <div className="screen-code">{v.padEnd(4, '•')}</div>
      </div>
      {ok ? <Win text="Ouvert !" /> : (
        <div className="keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', ''].map((d, i) =>
            d ? (
              <button key={i} className="btn" onPointerDown={() => (d === '⌫' ? setV(v.slice(0, -1)) : press(d))}>
                {d}
              </button>
            ) : (
              <span key={i} />
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** Feux : mémoriser l'ordre d'allumage des 4 brûleurs */
function Simon({ onDone }: { onDone: () => void }) {
  const seq = useMemo(() => Array.from({ length: 4 }, () => Math.floor(Math.random() * 4)), []);
  const [show, setShow] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const [pos, setPos] = useState(0);
  const [won, setWon] = useState(false);
  const replay = () => {
    setPlaying(true);
    setPos(0);
    seq.forEach((b, i) => {
      setTimeout(() => {
        setShow(b);
        sfx('vote');
      }, 600 + i * 650);
      setTimeout(() => setShow(-1), 600 + i * 650 + 420);
    });
    setTimeout(() => setPlaying(false), 600 + seq.length * 650);
  };
  useEffect(replay, []); // eslint-disable-line react-hooks/exhaustive-deps
  const press = (b: number) => {
    if (playing || won) return;
    setShow(b);
    setTimeout(() => setShow(-1), 150);
    if (seq[pos] === b) {
      sfx('click');
      if (pos + 1 === seq.length) {
        setWon(true);
        onDone();
      } else setPos(pos + 1);
    } else {
      sfx('bad');
      setTimeout(replay, 400);
    }
  };
  return (
    <div className="tg">
      <p>{playing ? 'Regarde bien l’ordre des feux…' : 'À toi ! Allume les feux dans le même ordre.'}</p>
      <div className="burners">
        {[0, 1, 2, 3].map((b) => (
          <button key={b} className={`burner ${show === b ? 'lit' : ''}`} onPointerDown={() => press(b)}>
            {show === b ? '🔥' : ''}
          </button>
        ))}
      </div>
      {won && <Win text="Les fours chauffent !" />}
    </div>
  );
}
