import { memo, useEffect, useRef, useState } from 'react';
import { COLORS, type Hat } from '../../shared/protocol';
import { avatarSvg, svgUrl } from '../avatar';
import { net } from '../net';
import { useStore } from '../store';

export const Avatar = memo(function Avatar({ color, hat, size = 64, ghost, flip, className }: { color: number; hat: Hat; size?: number; ghost?: boolean; flip?: boolean; className?: string }) {
  return (
    <img
      className={className}
      src={svgUrl(avatarSvg(COLORS[color]?.hex ?? '#ccc', hat, { ghost }))}
      width={size}
      height={size}
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
      alt=""
      draggable={false}
    />
  );
});

export function ErrorBox() {
  const error = useStore((s) => s.error);
  return error ? <div className="error">⚠️ {error}</div> : null;
}

export function Chat({ disabled, placeholder }: { disabled?: boolean; placeholder?: string }) {
  const chat = useStore((s) => s.chat);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo(0, box.current.scrollHeight);
  }, [chat]);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    void net.chat(t);
    setText('');
  };
  return (
    <div className="chat">
      <div className="chat-log" ref={box}>
        {chat.map((m) => (
          <div key={m.id} className={`msg ${m.from ? '' : 'sys'} ${m.ghost ? 'ghost' : ''}`}>
            {m.ghost && '👻 '}
            {m.from && <b style={{ color: m.color }}>{m.from} : </b>}
            {m.text}
          </div>
        ))}
      </div>
      <div className="chat-in">
        <input
          value={text}
          maxLength={160}
          disabled={disabled}
          placeholder={placeholder ?? 'Message…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') send();
          }}
        />
        <button className="btn small" disabled={disabled} onClick={send}>
          ➤
        </button>
      </div>
    </div>
  );
}
