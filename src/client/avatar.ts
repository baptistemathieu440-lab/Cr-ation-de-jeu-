import type { Hat, KillStyle } from '../shared/protocol';

/**
 * Personnage « patate » en SVG, utilisé à la fois par l'interface (React) et par la carte (texture Phaser).
 * Vue de face légèrement plongeante, regard vers la droite (on retourne l'image pour la gauche).
 */
function darken(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k)));
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

function hatSvg(hat: Hat) {
  switch (hat) {
    case 'toque':
      return `<g><rect x="34" y="16" width="32" height="12" rx="3" fill="#fff" stroke="#2b1b3d" stroke-width="3"/><circle cx="38" cy="12" r="9" fill="#fff" stroke="#2b1b3d" stroke-width="3"/><circle cx="50" cy="7" r="10" fill="#fff" stroke="#2b1b3d" stroke-width="3"/><circle cx="62" cy="12" r="9" fill="#fff" stroke="#2b1b3d" stroke-width="3"/><rect x="36" y="14" width="28" height="12" fill="#fff"/></g>`;
    case 'couronne':
      return `<path d="M33 28 L33 10 L42 19 L50 6 L58 19 L67 10 L67 28 Z" fill="#ffd60a" stroke="#2b1b3d" stroke-width="3" stroke-linejoin="round"/><circle cx="50" cy="20" r="3" fill="#e63946"/>`;
    case 'beret':
      return `<ellipse cx="48" cy="24" rx="22" ry="9" fill="#d62828" stroke="#2b1b3d" stroke-width="3"/><rect x="46" y="11" width="4" height="7" fill="#2b1b3d"/>`;
    case 'casquette':
      return `<path d="M30 28 Q30 10 50 10 Q70 10 70 28 Z" fill="#3a86ff" stroke="#2b1b3d" stroke-width="3"/><path d="M62 26 L86 28 L84 32 L60 30 Z" fill="#3a86ff" stroke="#2b1b3d" stroke-width="3" stroke-linejoin="round"/>`;
    case 'fleur':
      return `<g transform="translate(62 22)"><circle r="5" cx="0" cy="-7" fill="#ff70a6"/><circle r="5" cx="7" cy="0" fill="#ff70a6"/><circle r="5" cx="0" cy="7" fill="#ff70a6"/><circle r="5" cx="-7" cy="0" fill="#ff70a6"/><circle r="4" fill="#ffd60a" stroke="#2b1b3d" stroke-width="1.5"/></g>`;
    default:
      return '';
  }
}

export function avatarSvg(hex: string, hat: Hat, opts: { ghost?: boolean; step?: number } = {}) {
  const dark = darken(hex, 0.62);
  const step = opts.step ?? 0;
  const feet =
    step === 0
      ? `<ellipse cx="38" cy="94" rx="10" ry="5" fill="${dark}" stroke="#2b1b3d" stroke-width="3"/><ellipse cx="62" cy="94" rx="10" ry="5" fill="${dark}" stroke="#2b1b3d" stroke-width="3"/>`
      : step === 1
        ? `<ellipse cx="34" cy="92" rx="10" ry="5" fill="${dark}" stroke="#2b1b3d" stroke-width="3"/><ellipse cx="64" cy="95" rx="10" ry="5" fill="${dark}" stroke="#2b1b3d" stroke-width="3"/>`
        : `<ellipse cx="40" cy="95" rx="10" ry="5" fill="${dark}" stroke="#2b1b3d" stroke-width="3"/><ellipse cx="66" cy="92" rx="10" ry="5" fill="${dark}" stroke="#2b1b3d" stroke-width="3"/>`;
  const body = `
    ${opts.ghost ? '' : feet}
    <path d="M50 22 C74 20 84 40 82 60 C80 82 66 92 48 91 C28 90 17 78 18 56 C19 36 30 23 50 22 Z" fill="${hex}" stroke="#2b1b3d" stroke-width="4"/>
    <path d="M30 44 C28 56 30 70 38 80" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="5" stroke-linecap="round"/>
    <circle cx="66" cy="70" r="2.2" fill="${dark}"/><circle cx="58" cy="80" r="1.8" fill="${dark}"/><circle cx="36" cy="62" r="1.8" fill="${dark}"/>
    <ellipse cx="58" cy="50" rx="8" ry="9" fill="#fff" stroke="#2b1b3d" stroke-width="2.5"/>
    <ellipse cx="74" cy="50" rx="6.5" ry="8.5" fill="#fff" stroke="#2b1b3d" stroke-width="2.5"/>
    <circle cx="61" cy="51" r="3.6" fill="#2b1b3d"/><circle cx="76" cy="51" r="3.2" fill="#2b1b3d"/>
    <circle cx="62" cy="49.5" r="1.2" fill="#fff"/><circle cx="77" cy="49.5" r="1.1" fill="#fff"/>
    <ellipse cx="52" cy="64" rx="5" ry="3" fill="#ff8fab" opacity=".7"/>
    <path d="M62 66 Q68 71 74 65" fill="none" stroke="#2b1b3d" stroke-width="3" stroke-linecap="round"/>
    ${hatSvg(hat)}`;
  const ghost = opts.ghost ? ` opacity=".55"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><g${ghost}>${body}${opts.ghost ? '<path d="M22 80 Q30 96 40 86 Q50 98 60 86 Q70 96 80 80" fill="' + hex + '" stroke="#2b1b3d" stroke-width="3"/>' : ''}</g></svg>`;
}

/** patate éliminée : version cartoon selon l'arme */
export function bodySvg(hex: string, style: KillStyle) {
  const dark = darken(hex, 0.62);
  const xeyes = (x: number, y: number) =>
    `<path d="M${x - 5} ${y - 5} l10 10 M${x + 5} ${y - 5} l-10 10" stroke="#2b1b3d" stroke-width="3" stroke-linecap="round"/>`;
  const splat = `<path d="M18 70 Q10 60 24 58 Q22 46 36 52 Q44 40 54 50 Q66 42 70 54 Q86 52 80 64 Q92 72 78 76 Q80 88 64 82 Q54 92 44 82 Q30 90 28 80 Q12 82 18 70 Z" fill="#e63946" opacity=".85"/>`;
  let art = '';
  if (style === 'poele') {
    // galette aplatie + poêle posée à côté
    art = `${splat}<ellipse cx="50" cy="68" rx="34" ry="12" fill="${hex}" stroke="#2b1b3d" stroke-width="4"/>${xeyes(44, 66)}${xeyes(58, 66)}
      <ellipse cx="74" cy="40" rx="18" ry="14" fill="#3d3d3d" stroke="#2b1b3d" stroke-width="3"/><rect x="86" y="24" width="8" height="22" rx="3" transform="rotate(35 90 35)" fill="#6b4226" stroke="#2b1b3d" stroke-width="2"/>`;
  } else if (style === 'rouleau') {
    art = `${splat}<rect x="16" y="56" width="68" height="20" rx="10" fill="${hex}" stroke="#2b1b3d" stroke-width="4"/>${xeyes(42, 66)}${xeyes(58, 66)}
      <rect x="10" y="38" width="80" height="14" rx="7" fill="#d4a373" stroke="#2b1b3d" stroke-width="3"/><rect x="2" y="41" width="12" height="8" rx="3" fill="#a0522d"/><rect x="86" y="41" width="12" height="8" rx="3" fill="#a0522d"/>`;
  } else if (style === 'friteuse') {
    // ne dépassent que des frites dorées et un pied
    art = `<rect x="18" y="48" width="64" height="40" rx="6" fill="#9aa5b1" stroke="#2b1b3d" stroke-width="4"/><rect x="22" y="44" width="56" height="10" rx="4" fill="#ffd166" stroke="#2b1b3d" stroke-width="3"/>
      <rect x="30" y="26" width="8" height="24" rx="3" fill="#ffd166" stroke="#2b1b3d" stroke-width="2" transform="rotate(-12 34 38)"/><rect x="46" y="22" width="8" height="28" rx="3" fill="#ffd166" stroke="#2b1b3d" stroke-width="2"/>
      <rect x="62" y="28" width="8" height="22" rx="3" fill="#ffd166" stroke="#2b1b3d" stroke-width="2" transform="rotate(14 66 38)"/>
      <ellipse cx="80" cy="38" rx="9" ry="5" fill="${dark}" stroke="#2b1b3d" stroke-width="3" transform="rotate(-40 80 38)"/>
      <circle cx="30" cy="58" r="3" fill="#fff" opacity=".7"/><circle cx="68" cy="62" r="2.5" fill="#fff" opacity=".7"/>`;
  } else {
    art = `${splat}<ellipse cx="50" cy="76" rx="32" ry="10" fill="${hex}" stroke="#2b1b3d" stroke-width="4"/>
      <path d="M24 70 L30 44 L70 44 L76 70 Z" fill="#4a4e5a" stroke="#2b1b3d" stroke-width="4" stroke-linejoin="round"/><rect x="36" y="30" width="28" height="16" rx="3" fill="#5a5e6a" stroke="#2b1b3d" stroke-width="3"/>
      <text x="50" y="62" font-size="13" font-weight="bold" text-anchor="middle" fill="#fff" font-family="sans-serif">10 T</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">${art}</svg>`;
}

export const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
/** variante base64 : le chargeur de Phaser décode les data-URI en base64 */
export const svgB64 = (svg: string) => `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
