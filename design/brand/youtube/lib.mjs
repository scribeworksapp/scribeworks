// Page shell, fonts and the speech waveform. Pages are drawn in .out/, so font paths are relative to that folder.
const FONTS = [400, 500, 600, 700, 800].map((w) => `@font-face{font-family:'Inter';font-weight:${w};src:url('../fonts/inter-latin-${w}-normal.woff2')}`).join('');
export const page = (w, h, css, body, clear) => `<!doctype html><meta charset="utf-8"><style>${FONTS}*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:${clear ? 'transparent' : '#000'}}body{position:relative;-webkit-font-smoothing:antialiased}
.abs{position:absolute}.nw{white-space:nowrap}${css}</style>${body}`;
export const rng = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0), ((s ^ (s >>> 13)) >>> 0) / 4294967296);
// Speech-like bars: syllables grouped in phrases with short silences. Returns an array of 0..1.
export function speech(n, seed = 7) {
  const r = rng(seed), out = []; let left = 0, gap = 0, amp = 1;
  for (let i = 0; i < n; i++) {
    if (gap > 0) { out.push(0.04); gap--; continue; }
    if (left <= 0) { left = 9 + Math.floor(r() * 22); amp = 0.55 + r() * 0.45; }
    const syl = 0.55 + 0.45 * Math.sin(i * 1.15 + seed); out.push(Math.max(0.07, amp * syl * (0.55 + 0.45 * r())));
    if (--left <= 0) gap = 2 + Math.floor(r() * 4);
  }
  return out;
}
export const wave = ({ x = 0, y, w, h, bar = 10, gap = 10, seed = 7, color, color2, split = 1 }) => {
  const n = Math.floor(w / (bar + gap)), v = speech(n, seed);
  return `<svg class="abs" style="left:${x}px;top:${y - h / 2}px" width="${w}" height="${h}">${v.map((a, i) => { const bh = Math.max(bar, a * h); return `<rect x="${i * (bar + gap)}" y="${(h - bh) / 2}" width="${bar}" height="${bh}" rx="${bar / 2}" fill="${i / n < split ? color : color2}"/>`; }).join('')}</svg>`;
};
