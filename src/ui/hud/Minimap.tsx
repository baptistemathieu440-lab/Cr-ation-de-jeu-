import { useEffect, useRef } from 'react';
import { useSession } from './context';

const SIZE = 196;

/** Mini-carte tactique : nord en haut, clic = centrer la caméra */
export function Minimap() {
  const session = useSession();
  const ref = useRef<HTMLCanvasElement>(null);
  const bgRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const sim = session.sim;
    const map = sim.map;
    const half = map.half;
    const k = SIZE / (half * 2);
    const tx = (x: number) => (x + half) * k;
    const tz = (z: number) => (z + half) * k;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // fond statique
    const bg = document.createElement('canvas');
    bg.width = bg.height = SIZE * dpr;
    const g = bg.getContext('2d')!;
    g.scale(dpr, dpr);
    g.fillStyle = '#0c1118';
    g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = '#1b2330';
    for (const s of map.sidewalks) g.fillRect(tx(s.minX), tz(s.minZ), (s.maxX - s.minX) * k, (s.maxZ - s.minZ) * k);
    g.fillStyle = '#262f3d';
    for (const r of map.roads) g.fillRect(tx(r.rect.minX), tz(r.rect.minZ), (r.rect.maxX - r.rect.minX) * k, (r.rect.maxZ - r.rect.minZ) * k);
    for (const z of map.zones) {
      if (z.kind === 'park') g.fillStyle = '#16301f';
      else if (z.kind === 'plaza') g.fillStyle = '#2b3240';
      else continue;
      g.fillRect(tx(z.rect.minX), tz(z.rect.minZ), (z.rect.maxX - z.rect.minX) * k, (z.rect.maxZ - z.rect.minZ) * k);
    }
    g.fillStyle = '#3a4456';
    for (const b of map.buildings) g.fillRect(tx(b.rect.minX), tz(b.rect.minZ), (b.rect.maxX - b.rect.minX) * k, (b.rect.maxZ - b.rect.minZ) * k);
    for (const zid of sim.director.protectedZones) {
      const z = map.zones.find((zz) => zz.id === zid);
      if (!z) continue;
      g.strokeStyle = 'rgba(255,71,87,0.9)';
      g.setLineDash([3, 2]);
      g.strokeRect(tx(z.rect.minX), tz(z.rect.minZ), (z.rect.maxX - z.rect.minX) * k, (z.rect.maxZ - z.rect.minZ) * k);
      g.setLineDash([]);
    }
    if (sim.director.marchPath.length > 1) {
      g.strokeStyle = 'rgba(255,210,63,0.5)';
      g.lineWidth = 2;
      g.beginPath();
      sim.director.marchPath.forEach((p, i) => (i ? g.lineTo(tx(p.x), tz(p.z)) : g.moveTo(tx(p.x), tz(p.z))));
      g.stroke();
      g.lineWidth = 1;
    }
    bgRef.current = bg;

    const c = ref.current!;
    c.width = c.height = SIZE * dpr;
    c.style.width = c.style.height = `${SIZE}px`;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    let lastDraw = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - lastDraw < 120) return;
      lastDraw = t;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bg, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const gc of sim.gas) {
        ctx.fillStyle = 'rgba(220,230,200,0.25)';
        ctx.beginPath();
        ctx.arc(tx(gc.x), tz(gc.z), gc.radius * k, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const f of sim.fires) {
        ctx.fillStyle = '#ff7a1a';
        ctx.beginPath();
        ctx.arc(tx(f.x), tz(f.z), 2.5 + f.intensity * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const cv of sim.civs) {
        if (cv.state === 'gone' || cv.state === 'detained') continue;
        const a = cv.anger;
        ctx.fillStyle = cv.state === 'injured' ? '#ffffff' : cv.groupTag === 'ambient' ? '#55606f' : a > 0.65 ? '#ff4757' : a > 0.35 ? '#ffb020' : '#a3b1c4';
        ctx.fillRect(tx(cv.x) - 0.8, tz(cv.z) - 0.8, 1.7, 1.7);
      }
      for (const u of sim.units) {
        ctx.fillStyle = u.color;
        for (const id of u.memberIds) {
          const o = sim.cop(id);
          if (!o || o.state === 'embarked') continue;
          ctx.fillRect(tx(o.x) - 1.2, tz(o.z) - 1.2, 2.4, 2.4);
        }
      }
      for (const v of sim.vehicles) {
        ctx.fillStyle = v.id === session.selectedVehicle ? '#4cc3ff' : '#d9e2ee';
        ctx.save();
        ctx.translate(tx(v.x), tz(v.z));
        ctx.rotate(-v.heading);
        ctx.fillRect(-1.5, -3, 3, 6);
        ctx.restore();
      }
      // cible caméra
      const cam = session.view.cam;
      const r = Math.max(6, cam.distance * k * 0.6);
      ctx.strokeStyle = 'rgba(76,195,255,0.8)';
      ctx.strokeRect(tx(cam.target.x) - r, tz(cam.target.z) - r * 0.7, r * 2, r * 1.4);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [session]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const half = session.sim.map.half;
    const x = ((e.clientX - rect.left) / rect.width) * half * 2 - half;
    const z = ((e.clientY - rect.top) / rect.height) * half * 2 - half;
    session.focusPoint(x, z);
  };
  const onContext = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const half = session.sim.map.half;
    session.orderMove(((e.clientX - rect.left) / rect.width) * half * 2 - half, ((e.clientY - rect.top) / rect.height) * half * 2 - half);
  };
  return (
    <div className="panel minimap" title="Clic : centrer la vue · Clic droit : déplacer la sélection">
      <canvas ref={ref} onClick={onClick} onContextMenu={onContext} />
    </div>
  );
}
