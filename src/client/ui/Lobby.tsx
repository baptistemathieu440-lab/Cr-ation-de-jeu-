import { useEffect, useRef, useState } from 'react';
import { MISSIONS, missionById } from '../../shared/missions';
import { sfx } from '../audio';
import { session } from '../session';
import { useStore } from '../store';
import { Difficulty, ErrorBox, Page } from './common';

export function JoinScreen() {
  const busy = useStore((s) => s.busy);
  const [code, setCode] = useState('');
  const join = async () => {
    if (code.trim().length < 4) return;
    sfx('click');
    useStore.setState({ busy: true, error: '' });
    try {
      await session.joinRoom(code.trim().toUpperCase());
    } catch (e) {
      useStore.setState({ error: (e as Error).message });
    } finally {
      useStore.setState({ busy: false });
    }
  };
  return (
    <Page title="Rejoindre une partie">
      <p>Entrez le code donné par l’hôte de la partie :</p>
      <input
        className="code-input"
        autoFocus
        value={code}
        maxLength={5}
        placeholder="ABCDE"
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
        onKeyDown={(e) => e.key === 'Enter' && join()}
      />
      <button className="btn big green" disabled={busy || code.length < 4} onClick={join}>
        {busy ? 'Connexion…' : 'Rejoindre'}
      </button>
      <ErrorBox />
    </Page>
  );
}

export function Chat({ compact }: { compact?: boolean }) {
  const chat = useStore((s) => s.chat);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo(0, box.current.scrollHeight);
  }, [chat]);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    session.chat(t);
    setText('');
  };
  return (
    <div className={`chat ${compact ? 'compact' : ''}`}>
      <div className="chat-log" ref={box}>
        {chat.map((m) => (
          <div key={m.id} className={m.from ? 'msg' : 'msg sys'}>
            {m.from && <b style={{ color: m.color }}>{m.from} : </b>}
            {m.text}
          </div>
        ))}
        {!chat.length && <div className="msg sys">Aucun message pour l’instant.</div>}
      </div>
      <div className="chat-in">
        <input
          value={text}
          maxLength={200}
          placeholder="Écrire un message…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') send();
            if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
          }}
        />
        <button className="btn small" onClick={send}>
          ➤
        </button>
      </div>
    </div>
  );
}

export function LobbyScreen() {
  const { lobby, myId, busy, conn } = useStore();
  const [copied, setCopied] = useState(false);
  if (!lobby) return null;
  const host = lobby.hostId === myId;
  const mission = missionById(lobby.missionId);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lobby.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* rien */
    }
  };
  const start = async () => {
    sfx('click');
    useStore.setState({ busy: true, error: '' });
    try {
      await session.startMulti();
    } catch (e) {
      useStore.setState({ error: (e as Error).message });
    } finally {
      useStore.setState({ busy: false });
    }
  };
  return (
    <div className="page">
      <div className="card page-card wide lobby">
        <div className="page-head">
          <button className="btn ghost" onClick={() => session.leave()}>
            ← Quitter
          </button>
          <h2>Salon de la partie</h2>
          {conn !== 'ok' && <span className="pill warn">Reconnexion…</span>}
        </div>
        <div className="lobby-grid">
          <div>
            <div className="code-box">
              <div className="muted">Code à partager</div>
              <div className="code" data-testid="room-code">
                {lobby.code}
              </div>
              <button className="btn small" onClick={copy}>
                {copied ? '✔ Copié' : '📋 Copier'}
              </button>
            </div>
            <h3>
              Joueurs ({lobby.players.length}/8)
            </h3>
            <ul className="players">
              {lobby.players.map((p) => (
                <li key={p.id} className={p.connected ? '' : 'off'}>
                  <span className="dot" style={{ background: p.color }} />
                  {p.name}
                  {p.host && <span className="pill">hôte</span>}
                  {p.id === myId && <span className="pill me">vous</span>}
                  {!p.connected && <span className="pill warn">déconnecté</span>}
                </li>
              ))}
            </ul>
            <p className="muted small">Chaque joueur reçoit ses propres escouades (anneau de sa couleur). Plus vous êtes nombreux, plus il y a d’unités.</p>
          </div>
          <div>
            <h3>Mission {host ? '(choisissez)' : ''}</h3>
            <div className="mission-list">
              {MISSIONS.map((m) => (
                <button
                  key={m.id}
                  className={`mission ${m.id === lobby.missionId ? 'sel' : ''}`}
                  disabled={!host}
                  onClick={() => {
                    sfx('click');
                    session.setMission(m.id);
                  }}
                >
                  <span className="emoji">{m.emoji}</span>
                  <span>
                    <b>{m.title}</b>
                    <small>
                      {m.pitch} · {Math.round(m.duration / 60)} min <Difficulty d={m.difficulty} />
                    </small>
                  </span>
                </button>
              ))}
            </div>
            <p className="brief">{mission.briefing}</p>
          </div>
          <div className="lobby-chat">
            <h3>Discussion</h3>
            <Chat />
          </div>
        </div>
        <div className="lobby-foot">
          <ErrorBox />
          {host ? (
            <button className="btn big green" disabled={busy} onClick={start} data-testid="start">
              ▶ Lancer la mission
            </button>
          ) : (
            <div className="waiting">⏳ En attente du lancement par l’hôte…</div>
          )}
        </div>
      </div>
    </div>
  );
}
