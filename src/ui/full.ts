/** Full screen, including the awkward cases: pages embedded without permission for it, and iPhones, which only do it for video. */
type Doc = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type Root = HTMLElement & { webkitRequestFullscreen?: () => void };
const d = document as Doc, embedded = () => { try { return window.self !== window.top; } catch { return true; } };

export const isFull = () => !!(d.fullscreenElement ?? d.webkitFullscreenElement);
/** `yes`, `tab` when only the page around the game stands in the way, or `no`. */
export const canFull = (): 'yes' | 'tab' | 'no' => (d.fullscreenEnabled || d.webkitFullscreenEnabled ? 'yes' : embedded() ? 'tab' : 'no');

/** Must be called from a click or a key press. Resolves to what happened. */
export async function toggleFull(): Promise<'on' | 'off' | 'tab' | 'failed'> {
  try {
    if (isFull()) { await (d.exitFullscreen?.() ?? d.webkitExitFullscreen?.()); return 'off'; }
    if (canFull() === 'yes') {
      const r = document.documentElement as Root; await (r.requestFullscreen?.({ navigationUI: 'hide' }) ?? r.webkitRequestFullscreen?.());
      // Where the browser allows it, Esc pauses instead of throwing you out; holding it still leaves.
      (navigator as Navigator & { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard?.lock?.(['Escape']).catch(() => {});
      return 'on';
    }
  } catch { /* refused: fall through to a tab of its own */ }
  return embedded() && window.open(location.href, '_blank') ? 'tab' : 'failed';
}
export function onFull(f: () => void) { d.addEventListener('fullscreenchange', f); d.addEventListener('webkitfullscreenchange', f); }
