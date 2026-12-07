import type { ReactNode } from 'react';
import { useApp } from '../../store/appStore';

export function ScreenFrame({ title, crumb, children, actions, onBack }: { title: string; crumb?: string; children: ReactNode; actions?: ReactNode; onBack?: () => void }) {
  const go = useApp((s) => s.go);
  return (
    <div className="screen">
      <div className="light-bar" />
      <div className="screen-header">
        <button className="btn ghost" onClick={onBack ?? (() => go('menu'))}>← Retour</button>
        <div className="col" style={{ gap: 2 }}>
          {crumb && <span className="crumb">{crumb}</span>}
          <h1>{title}</h1>
        </div>
        <div className="spacer" />
        {actions}
        <ProfileBadge />
      </div>
      <div className="screen-body">{children}</div>
    </div>
  );
}

export function ProfileBadge() {
  const profile = useApp((s) => s.profile);
  if (!profile) return null;
  return (
    <div className="row" style={{ gap: 14, fontSize: 12 }}>
      <span className="dim">{profile.commander}</span>
      <span className="chip blue">{formatMoneyShort(profile.budget)}</span>
      <span className="chip">Réputation {Math.round(profile.reputation)}</span>
    </div>
  );
}

export function formatMoneyShort(n: number) {
  return `${Math.round(n).toLocaleString('fr-FR')} €`;
}

export function colorFor(v: number, invert = false) {
  const x = invert ? 100 - v : v;
  return x >= 66 ? 'var(--green)' : x >= 40 ? 'var(--amber)' : 'var(--red)';
}

export function Bar({ value, max = 100, color, invert }: { value: number; max?: number; color?: string; invert?: boolean }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="bar">
      <i style={{ width: `${pct}%`, background: color ?? colorFor(pct, invert) }} />
    </div>
  );
}

export function Gauge({ label, value, max = 100, invert, suffix = '', color }: { label: string; value: number; max?: number; invert?: boolean; suffix?: string; color?: string }) {
  return (
    <div className="gauge">
      <div className="lbl">
        <span>{label}</span>
        <b>{Math.round(value)}{suffix}</b>
      </div>
      <Bar value={value} max={max} invert={invert} color={color} />
    </div>
  );
}

export function Panel({ title, tag, children, className, style }: { title: ReactNode; tag?: ReactNode; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={`panel ${className ?? ''}`} style={style}>
      <div className="panel-h">
        {title}
        {tag && <span className="tag">{tag}</span>}
      </div>
      <div className="panel-b">{children}</div>
    </div>
  );
}

export function Stars({ n, max = 5 }: { n: number; max?: number }) {
  return <span className="stars">{'★'.repeat(n)}<span style={{ color: 'var(--line2)' }}>{'★'.repeat(max - n)}</span></span>;
}

export function Shield({ size = 44 }: { size?: number }) {
  return (
    <svg className="shield" width={size} height={size * 1.15} viewBox="0 0 40 46">
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d3a6a" />
          <stop offset="1" stopColor="#0b1426" />
        </linearGradient>
      </defs>
      <path d="M20 1 38 7v14c0 12-8 20-18 24C10 41 2 33 2 21V7z" fill="url(#sg)" stroke="#3d8bff" strokeWidth="1.6" />
      <path d="M20 9v26M10 20h20" stroke="#ff4757" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="20" cy="20" r="4.5" fill="none" stroke="#dfe6f0" strokeWidth="1.4" />
    </svg>
  );
}

export function Sparkline({ data, max = 100, height = 60, color = '#ff8a3d' }: { data: number[]; max?: number; height?: number; color?: string }) {
  const w = 300;
  if (data.length < 2) return <svg className="sparkline" viewBox={`0 0 ${w} ${height}`} />;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${height - (Math.min(max, v) / max) * (height - 4) - 2}`).join(' ');
  return (
    <svg className="sparkline" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" style={{ height }}>
      <line x1="0" x2={w} y1={height - 0.7 * (height - 4) - 2} y2={height - 0.7 * (height - 4) - 2} stroke="rgba(255,71,87,0.35)" strokeDasharray="4 4" />
      <polyline points={`0,${height} ${pts} ${w},${height}`} fill="rgba(255,138,61,0.12)" stroke="none" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.v} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)}>{o.l}</button>
      ))}
    </div>
  );
}

export function KV({ items }: { items: [string, ReactNode][] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', fontSize: 12.5 }}>
      {items.map(([k, v]) => (
        <div key={k} style={{ display: 'contents' }}>
          <span className="dimmer">{k}</span>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}
