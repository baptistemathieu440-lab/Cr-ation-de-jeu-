import { MAPS, getMap } from '../../shared/map';
import { useState } from 'react';
import { COLORS, HATS, MIN_PLAYERS } from '../../shared/protocol';
import { sfx } from '../audio';
import { net } from '../net';
import { useStore } from '../store';
import { Avatar, Chat, ErrorBox } from './common';

const HAT_NAMES: Record<string, string> = { toque: 'Toque', couronne: 'Couronne', beret: 'Béret', casquette: 'Casquette', fleur: 'Fleur', aucun: 'Rien' };

export function LobbyScreen() {
  const { lobby, myId, busy, conn, setPrefs } = useStore();
  const [copied, setCopied] = useState(false);
  if (!lobby) return null;
  const me = lobby.players.find((p) => p.id === myId);
  const host = lobby.hostId === myId;
  const n = lobby.players.filter((p) => p.connected).length;
  const taken = new Set(lobby.players.filter((p) => p.id !== myId).map((p) => p.color));
  const s = lobby.settings;
  const start = async () => {
    sfx('click');
    useStore.setState({ busy: true, error: '' });
    try {
      await net.start();
    } catch (e) {
      useStore.setState({ error: (e as Error).message });
    } finally {
      useStore.setState({ busy: false });
    }
  };
  const share = async () => {
    const text = `Viens jouer à COUP D’POÊLE ! ${window.location.origin} – code : ${lobby.code}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      /* annulé */
    }
  };
  return (
    <div className="screen lobby scroll">
      <div className="lobby-wrap">
        <header className="lobby-head">
          <button className="btn small ghost" onClick={() => net.leave()}>
            ← Quitter
          </button>
          <div className="code-box">
            <span>CODE</span>
            <b data-testid="room-code">{lobby.code}</b>
            <button className="btn small" onClick={share}>
              {copied ? '✔ Copié' : '📤 Partager'}
            </button>
          </div>
          {conn !== 'ok' && <span className="pill red">Reconnexion…</span>}
        </header>

        <div className="lobby-grid">
          <section className="card">
            <h3>
              Cuisiniers ({lobby.players.length}/10)
            </h3>
            <div className="crew">
              {lobby.players.map((p) => (
                <div key={p.id} className={`crew-card ${p.connected ? '' : 'off'} ${p.id === myId ? 'me' : ''}`}>
                  <Avatar color={p.color} hat={p.hat} size={58} />
                  <span className="pname">{p.name}</span>
                  {p.host && <span className="pill">👨‍🍳 chef</span>}
                </div>
              ))}
            </div>
            {host ? (
              <div className="settings">
                <h4>Réglages (chef)</h4>
                <div className="maps">
                  {MAPS.map((m) => (
                    <button key={m.id} className={'map-card' + (s.map === m.id ? ' on' : '')} onClick={() => net.settings({ map: m.id })}>
                      <span className="map-emoji">{m.emoji}</span>
                      <b>{m.name}</b>
                      <small>{m.desc}</small>
                    </button>
                  ))}
                </div>
                <label>
                  Frites Masquées
                  <div className="seg">
                    {[1, 2].map((v) => (
                      <button key={v} className={s.impostors === v ? 'on' : ''} onClick={() => net.settings({ impostors: v as 1 | 2 })}>
                        {v}
                      </button>
                    ))}
                  </div>
                </label>
                <label>
                  Recharge poêle
                  <div className="seg">
                    {[15, 20, 25, 30, 40].map((v) => (
                      <button key={v} className={s.killCooldown === v ? 'on' : ''} onClick={() => net.settings({ killCooldown: v })}>
                        {v}s
                      </button>
                    ))}
                  </div>
                </label>
                <label>
                  Tâches par patate
                  <div className="seg">
                    {[3, 4, 5, 6, 7].map((v) => (
                      <button key={v} className={s.tasks === v ? 'on' : ''} onClick={() => net.settings({ tasks: v })}>
                        {v}
                      </button>
                    ))}
                  </div>
                </label>
              </div>
            ) : (
              <p className="muted small">
                {getMap(s.map).emoji} <b>{getMap(s.map).name}</b> · {s.impostors} Frite{s.impostors > 1 ? 's' : ''} Masquée{s.impostors > 1 ? 's' : ''} · recharge {s.killCooldown}s · {s.tasks} tâches
              </p>
            )}
          </section>

          {me && (
            <section className="card look">
              <h3>Ton style</h3>
              <div className="look-preview">
                <Avatar color={me.color} hat={me.hat} size={130} />
                <b>{me.name}</b>
              </div>
              <div className="colors">
                {COLORS.map((c, i) => (
                  <button
                    key={c.id}
                    title={c.name}
                    className={`swatch ${me.color === i ? 'on' : ''}`}
                    disabled={taken.has(i)}
                    style={{ background: c.hex }}
                    onClick={() => {
                      sfx('click');
                      setPrefs({ color: i });
                      net.look(i, undefined);
                    }}
                  />
                ))}
              </div>
              <div className="hats">
                {HATS.map((h) => (
                  <button
                    key={h}
                    className={me.hat === h ? 'on' : ''}
                    onClick={() => {
                      sfx('click');
                      setPrefs({ hat: h });
                      net.look(undefined, h);
                    }}
                  >
                    <Avatar color={me.color} hat={h} size={40} />
                    <small>{HAT_NAMES[h]}</small>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="card chat-card">
            <h3>Discussion</h3>
            <Chat />
          </section>
        </div>

        <footer className="lobby-foot">
          <ErrorBox />
          {host ? (
            <button className="btn big yellow" disabled={busy || (n > 1 && n < MIN_PLAYERS)} onClick={start} data-testid="start">
              {n === 1 ? '🥔 Entraînement solo' : n < MIN_PLAYERS ? `En attente… (${MIN_PLAYERS} joueurs minimum)` : `🍳 Lancer la partie (${n} joueurs)`}
            </button>
          ) : (
            <div className="waiting">⏳ Le chef va lancer la partie… Choisis ta couleur et ton chapeau !</div>
          )}
        </footer>
      </div>
    </div>
  );
}
