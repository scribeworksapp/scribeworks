// Draws the ScribeWorks YouTube channel art: the Rubric palette (../tokens.json), the logos in ../logo, Inter headlines.
import fs from 'node:fs'; import { page, wave } from './lib.mjs';
const L = { ground:'#faf7f2', panel:'#fff', edge:'#e8e1d6', edge2:'#d6ccbe', ink:'#1d1a17', dim:'#2f2a26', muted:'#6b635a', faint:'#756d64', signal:'#c8401e', text:'#b23517', soft:'#fbe7df' };
const D = { ground:'#151210', panel:'#1e1a17', edge:'#2f2925', edge2:'#3d3530', ink:'#f3eee7', dim:'#e2dbd2', muted:'#a89f95', signal:'#f0643f', text:'#f47a58', soft:'#3a211a' };
const svg = (n) => fs.readFileSync(new URL(`../logo/${n}.svg`, import.meta.url), 'utf8');
const size = (s, h) => s.replace('<svg ', `<svg height="${h}" style="display:block" `);
const lock = (dark, h) => size(svg(dark ? 'lockup-dark' : 'lockup-light'), h);
const base = `body{font-family:Inter,sans-serif}.h{font-weight:800;letter-spacing:-.045em;line-height:1.0}.t{font-variant-numeric:tabular-nums;font-weight:500}`;
const full = (bg) => `<div class="abs" style="inset:0;background:${bg}"></div>`;
const pulse = '17,48 22,48 24,45 27,51 30,44 33,51 36,45 38.5,48 47,48';
// speaker colours from the app's timeline, light / dark
const SP = [['#5f9d99','#6fb3ae'],['#9583bd','#a695cf'],['#a3a860','#b4b96e'],['#bd9c77','#cdab85']];
const lanes = ({ x, y, w, lane, bar, dark, rows = 4, seed = 3, pad = 0 }) => {
  // one voice at a time, with the odd overlap, like the timeline above a transcript
  let out = '', s = seed, t = -40, last = -1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; r(); r();
  while (t < w) { let k = Math.floor(r() * rows); if (k === last) k = (k + 1 + Math.floor(r() * (rows - 1))) % rows; last = k; const len = lane * (1.1 + r() * 3.2); out += `<rect x="${t}" y="${k * lane + (lane - bar) / 2}" width="${len}" height="${bar}" rx="${bar * .22}" fill="${SP[k % 4][dark ? 1 : 0]}"/>`; t += len + lane * .16; }
  return `<svg class="abs" style="left:${x}px;top:${y}px" width="${w}" height="${lane * rows}">${out}</svg>`;
};
const LINES = [['00:00','Okay, let’s get started. Thanks for coming.'],['00:35','First item is the 1.4 release. Where are we?'],['05:10','The backend is done. We only have the export bug left.'],['09:20','I can fix that by Monday, if Priya reviews it the same day.'],['11:40','That’s fine. I’ll block the afternoon.'],['13:15','From the testing side, we need a build by Tuesday noon.'],['16:50','Then we cut the release candidate on Tuesday. Agreed?'],['17:05','Agreed. I’ll write the release notes by Monday evening.'],['21:30','Next, the storage budget for the new server.']];

// ── Banners (2560x1440; text stays in the centre 1544x423) ──────────────────────────
// A: the banner is a transcript, and the headline is the line being played.
const bannerA = () => { const ls = 150, top = LINES.slice(0, 4), bot = LINES.slice(4, 8);
  const row = ([t, s], y) => `<div class="abs nw" style="left:568px;top:${y}px;font-size:52px;letter-spacing:-.02em;color:${L.ink};opacity:.34"><span class="t" style="color:${L.text};position:absolute;right:100%;margin-right:56px">${t}</span>${s}</div>`;
  return page(2560, 1440, base, `${full(L.ground)}${top.map((l, i) => row(l, 508 - 66 - ls * (3 - i) - 44 ))  .join('')}${bot.map((l, i) => row(l, 932 + 50 + ls * i)).join('')}
  <div class="abs" style="left:0;right:0;top:508px;height:424px;background:${L.soft}"></div>
  ${wave({ x: 0, y: 720, w: 484, h: 250, seed: 12, color: L.signal, bar: 11, gap: 11 })}
  <div class="abs h nw" style="left:568px;top:592px;font-size:138px;color:${L.ink}">Record anything.</div>
  <div class="abs nw" style="left:574px;top:762px;font-size:51px;line-height:1.28;color:${L.muted};font-weight:500;letter-spacing:-.022em">Transcribed on your phone,<br>stored on your server.</div>
  ${wave({ x: 1690, y: 720, w: 880, h: 250, seed: 5, color: L.signal, color2: '#e3b9a9', split: .3, bar: 11, gap: 11 })}`); };
// B: a conversation as speaker lanes, dark.
const bannerB = () => page(2560, 1440, base, `${full(D.ground)}
  <div style="opacity:.3">${lanes({ x: 0, y: 24, w: 2560, lane: 106, bar: 62, dark: true, seed: 41 })}${lanes({ x: 0, y: 992, w: 2560, lane: 106, bar: 62, dark: true, seed: 97 })}</div>
  ${lanes({ x: 1530, y: 532, w: 1070, lane: 94, bar: 60, dark: true, seed: 15 })}
  <div class="abs" style="left:1530px;top:520px;width:6px;height:400px;border-radius:3px;background:${D.signal}"></div>
  <div class="abs h nw" style="left:568px;top:556px;font-size:136px;color:${D.ink}">See who<br>said what.</div>
  <div class="abs nw" style="left:574px;top:846px;font-size:40px;color:${D.muted};font-weight:500;letter-spacing:-.015em">Open source. On your phone and your server.</div>`);
// C: the mark's pulse at poster size on vermilion.
const bannerC = () => page(2560, 1440, base, `${full(L.signal)}
  <svg class="abs" style="left:0;top:0" width="2560" height="1440">  <polyline points="1370,790 1500,790 1560,640 1650,890 1740,560 1835,890 1925,640 1995,790 2600,790" fill="none" stroke="${L.ground}" stroke-width="34" stroke-linejoin="round" stroke-linecap="round"/><polyline points="-40,790 470,790" stroke="${L.ground}" stroke-width="34" stroke-linecap="round"/></svg>
  <div class="abs h nw" style="left:568px;top:574px;font-size:148px;color:#fff">You talk.<br>It writes.</div>`);

// ── Thumbnails (1280x720, rendered 3x). Keep the bottom-right 220x90 clear for YouTube's duration. ──
const fit = (lines, max, width) => Math.min(max, width / Math.max(...lines.map((l) => l.length * .54)));
const head = (lines, hl, s, c, mark) => lines.map((l, i) => i === hl ? `<span style="display:inline-block;position:relative;z-index:0;margin-top:${s * .1}px"><i style="position:absolute;z-index:-1;left:${-s * .1}px;right:${-s * .12}px;top:${s * .07}px;bottom:${-s * .1}px;background:${mark};border-radius:${s * .07}px"></i>${l}</span>` : l).join('<br>');
const thumbDemo = ({ lines, hl }) => { const s = fit(lines, 158, 790); return page(1280, 720, base, `${full(L.ground)}
  <div class="abs" style="left:64px;top:54px">${lock(false, 50)}</div>
  <div class="abs h nw" style="left:60px;top:128px;font-size:${s}px;color:${L.ink};line-height:1.04">${head(lines, hl, s, L.ink, '#f7cbbb')}</div>
  <div class="abs" style="left:0;right:0;top:500px;height:220px;background:${L.panel};border-top:3px solid ${L.edge}"></div>
  ${lanes({ x: 0, y: 512, w: 1290, lane: 49, bar: 33, dark: false, seed: 23 })}
  <div class="abs" style="left:822px;top:476px;width:7px;height:244px;background:${L.signal};border-radius:4px"></div><div class="abs" style="left:810px;top:462px;width:31px;height:31px;border-radius:50%;background:${L.signal}"></div>
  <div class="abs" style="right:70px;top:150px;width:330px;display:grid;gap:17px">${['Alex Morgan','Priya Nair','Sam Lee','Lena Fischer'].map((n, i) => `<div style="display:flex;align-items:center;gap:17px;font-size:34px;font-weight:600;letter-spacing:-.02em;color:${L.ink};white-space:nowrap"><i style="width:56px;height:56px;border-radius:50%;background:${SP[i][0]};flex:none"></i>${n}</div>`).join('')}</div>`); };
const thumbHow = ({ lines, cmd }) => { const s = fit(lines, 150, 1150); return page(1280, 720, base, `${full(L.signal)}
  <div class="abs" style="left:64px;top:54px;color:#fff;font-size:38px;font-weight:700;letter-spacing:-.02em;display:flex;align-items:center;gap:18px"><span style="color:${L.ground};line-height:0">${size(svg('mark-mono'), 54)}</span>How-to</div>
  <div class="abs h nw" style="left:60px;top:156px;font-size:${s}px;color:#fff;line-height:1.03">${lines.join('<br>')}</div>
  <div class="abs" style="left:64px;top:508px;width:880px;height:152px;border-radius:18px;background:${D.ground};display:flex;align-items:center;padding-left:46px;font:600 56px ui-monospace,'DejaVu Sans Mono',monospace;letter-spacing:-.03em;color:${D.ink};white-space:pre"><span style="color:${D.signal}">$ </span>${cmd}</div>`); };
const thumbNew = ({ title, month, items }) => page(1280, 720, base, `${full(D.ground)}
  <div class="abs" style="left:64px;top:54px">${lock(true, 50)}</div>
  <div class="abs h nw" style="left:60px;top:176px;font-size:140px;color:${D.ink}">${title.join('<br>')}</div>
  <div class="abs nw" style="left:66px;top:490px;font-size:46px;font-weight:600;color:${D.text};letter-spacing:-.02em">${month}</div>
  ${wave({ x: 66, y: 618, w: 560, h: 84, seed: 9, color: D.signal, color2: D.edge2, split: .62, bar: 8, gap: 8 })}
  <div class="abs" style="left:700px;top:112px;width:600px;display:grid;gap:22px">${items.map((t, i) => `<div style="height:142px;border-radius:20px 0 0 20px;background:${i ? D.panel : D.soft};border:2px solid ${i ? D.edge : '#5a3024'};border-right:0;display:flex;align-items:center;padding:0 34px;font-size:43px;font-weight:700;letter-spacing:-.03em;color:${D.ink};line-height:1.1">${t}</div>`).join('')}</div>`);
const short = ({ lines, hl, q, a, at }) => page(1080, 1920, base, `${full(L.ground)}
  <div class="abs" style="left:72px;top:150px">${lock(false, 66)}</div>
  <div class="abs h nw" style="left:68px;top:300px;font-size:${fit(lines, 168, 930)}px;color:${L.ink};line-height:1.05">${head(lines, hl, fit(lines, 168, 930), L.ink, '#f7cbbb')}</div>
  <div class="abs" style="left:150px;right:72px;top:790px;background:${L.ink};color:#fff;border-radius:44px 44px 10px 44px;padding:46px 54px;font-size:57px;font-weight:500;line-height:1.26;letter-spacing:-.015em">${q}</div>
  <div class="abs" style="left:72px;right:120px;top:1080px;background:#fff;border:3px solid ${L.edge};border-radius:44px 44px 44px 10px;padding:46px 54px;font-size:57px;line-height:1.28;color:${L.ink};letter-spacing:-.015em;font-weight:500">${a}<div style="margin-top:34px;width:max-content;display:flex;align-items:center;gap:20px;background:${L.soft};color:${L.text};border-radius:99px;padding:14px 30px 14px 18px;font-weight:700;font-size:44px"><svg width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="22" r="22" fill="${L.signal}"/><path d="M17 13l15 9-15 9z" fill="#fff"/></svg>${at}</div></div>`);
// End screen: the outlined slots are where YouTube's own elements go.
const end = () => page(1920, 1080, base, `${full(L.ground)}
  ${wave({ x: 0, y: 930, w: 980, h: 170, seed: 21, color: L.signal, color2: L.edge2, split: .55, bar: 10, gap: 10 })}
  <div class="abs" style="left:120px;top:100px">${lock(false, 62)}</div>
  <div class="abs h nw" style="left:114px;top:250px;font-size:132px;color:${L.ink}">Watch next</div>
  <div class="abs" style="left:120px;top:470px;width:290px;height:290px;border-radius:50%;background:${L.soft};border:4px solid ${L.edge2}"></div>
  <div class="abs" style="left:456px;top:548px;font-size:44px;line-height:1.35;color:${L.muted};font-weight:500;letter-spacing:-.02em">Subscribe<br><b style="color:${L.ink}">scribeworks.app</b></div>
  ${[96, 558].map((y) => `<div class="abs" style="left:1060px;top:${y}px;width:752px;height:423px;border-radius:20px;background:#f1ebe1;border:4px solid ${L.edge2}"></div>`).join('')}`);

export default (t) => [
  { name: 'profile', w: 800, h: 800, html: page(800, 800, '', size(svg('app-icon'), 800)) },
  { name: 'watermark', w: 300, h: 300, clear: true, html: page(300, 300, '', size(svg('mark'), 300), true) },
  { alt: true, name: 'banner-a-transcript', w: 2560, h: 1440, html: bannerA() }, { alt: true, name: 'banner-b-speakers', w: 2560, h: 1440, html: bannerB() }, { name: 'banner', w: 2560, h: 1440, html: bannerC() },
  ...t.map((x) => ({ name: x.file, w: x.type === 'short' ? 1080 : 1280, h: x.type === 'short' ? 1920 : 720, scale: x.type === 'short' ? 2 : 3, html: { demo: thumbDemo, howto: thumbHow, new: thumbNew, short }[x.type](x) })),
  { name: 'end-screen', w: 1920, h: 1080, html: end() },
];
