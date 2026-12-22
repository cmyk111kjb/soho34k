/** The wordmark: LOOPOUT, where the first two Os are the wheels of a bike on its way over. */
import { BONE, INK, RED, YEL, fitText, wheelieSilhouette } from '../world/atlas';

export function drawLogo(c: HTMLCanvasElement) {
  const W = 1500, H = 800, g = c.getContext('2d')!; c.width = W; c.height = H; c.className = 'logo'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'LOOPOUT');
  const h = 236, base = 742, S = h / 0.69, y = base - h, x0 = 214 + h / 2; // wheels exactly as tall as the letters
  const art = (q: CanvasRenderingContext2D, main: string, hole: string) => { q.fillStyle = main; q.beginPath(); for (const [a, b] of [[36, y], [98, y], [98, base - 50], [180, base - 50], [180, base], [36, base]]) q.lineTo(a, b); q.fill(); wheelieSilhouette(q, x0, base - h / 2, S, 0.17, main, hole); fitText(q, 'POUT', 916, y, 540, h, main); };
  // A dark keyline, drawn as fat copies underneath, so it holds up on any background.
  const k = document.createElement('canvas'); k.width = W; k.height = H; art(k.getContext('2d')!, INK, INK);
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; g.drawImage(k, Math.cos(a) * 14, Math.sin(a) * 14); }
  art(g, BONE, INK); g.fillStyle = RED; g.fillRect(36, base + 24, 1420, 14); g.fillStyle = YEL; g.fillRect(36, base + 24, 150, 14);
}
