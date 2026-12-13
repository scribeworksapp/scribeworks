// The phone screens drawn as HTML to match the app's design-parity baselines (src/ScribeWorks.Mobile/design-parity/
// screens.spec.ts-snapshots: p2-recordings, p3-new-recording, p4-recording, p3-phone-speakers, p1-sign-in). Each screen
// is drawn in the app's own dp at 412 x 892, with neutral sample data. Returns the markup of one phone. The icons are
// the app's own glyphs (MaterialCommunityIcons), by role as in src/ScribeWorks.Mobile/src/theme/TabIcon.tsx.
window.SW = window.SW || {};

// Glyph code points of MaterialCommunityIcons for the roles TabIcon.tsx names.
const GLYPH = {
  recordings: 0xf0279, sources: 0xf1425, settings: 0xf08bb, back: 0xf0141, more: 0xf01d8, search: 0xf0349,
  mic: 0xf036e, pause: 0xf03e4, stop: 0xf04db, import: 0xf0120, file: 0xf0e2a, device: 0xf00af, check: 0xf012c,
  bookmark: 0xf00c3, play: 0xf040a, forward: 0xf0142, language: 0xf05ca, phone: 0xf011c, warning: 0xf002a, info: 0xf02fd,
};
const icon = (name, px = 20) => `<i class="mi" style="font-size:${px}px">${String.fromCodePoint(GLYPH[name])}</i>`;
const SOURCE_ICON = { 'Voice recorder': 'device', 'Phone mic': 'mic', Files: 'file' };

const tabs = () => `<div class="tb"><span class="on">${icon('recordings', 24)}Recordings</span><span>${icon('sources', 24)}Sources</span><span>${icon('settings', 24)}Settings</span></div>`;
const pill = (kind, text) => `<span class="pill ${kind}">${text}</span>`;
const synced = pill('p-ok', `${icon('check', 11)} Synced`);
const row = (title, state, source, meta, progress) => `<div class="row"><span class="ri">${icon(SOURCE_ICON[source], 18)}</span>
  <span class="t">${title}</span>${state}<span class="m">${source} · ${meta}</span>
  ${progress ? `<div class="bar"><i style="width:${progress}%"></i></div>` : ''}</div>`;
const navBar = (title) => `<div class="nav"><span class="nb">${icon('back', 26)}</span><h1>${title}</h1><span class="nb">${icon('more', 24)}</span></div>`;
const line = (ts, text, cur) => `<div class="line${cur ? ' cur' : ''}"><span class="ts">${ts}</span><span class="tt">${text}</span></div>`;
const dock = (at, left, done, play) => `<div class="dock"><span class="pb">${icon(play ? 'play' : 'pause', 28)}</span>
  <div class="scrub"><div class="track"><i style="width:${done}%"></i><b style="left:${done}%"></b></div>
  <div class="ptime"><span>${at}</span><span>-${left}</span></div></div></div>`;
const rtabs = (active) => `<div class="rtabs"><span class="${active === 'Summary' ? 'on' : ''}">Summary</span><span class="${active === 'Transcript' ? 'on' : ''}">Transcript</span></div>`;
const meta = (state) => `<div class="rmeta"><span>${icon('device', 14)} Voice recorder</span><span>Today 09:00</span><span class="num">31:55</span>${state}</div>`;

// The record screen's level meter: recent bars, then the dotted line still to come.
const BARS = [6, 10, 18, 26, 14, 34, 52, 22, 40, 16, 8, 20];
const wave = () => `<svg class="wave" viewBox="0 0 412 90" width="412" height="90" aria-hidden="true">
  <g fill="var(--color-signal)">${BARS.map((h, i) => `<rect x="${16 + i * 4.4}" y="${45 - h / 2}" width="2.4" height="${h}" rx="1.2"/>`).join('')}</g>
  <g fill="var(--color-edge-strong)">${Array.from({ length: 52 }, (_, i) => `<rect x="${72 + i * 5.1}" y="44" width="2.4" height="2.4" rx="1.2"/>`).join('')}</g></svg>`;
const logo = (dark) => `../../../design/brand/logo/${dark ? 'mark-dark' : 'mark'}.svg`;

// The app's SpeakerAvatar (initials on a tint, ring in the text colour) and a turn: the speaker's name starts its first line.
const sav = (k, initials) => `<span class="sav k${k}">${initials}</span>`;
const spk = (k, name, lines) => `<div class="turn">${lines.map(([ts, text], i) => `<div class="line"><span class="ts">${ts}</span><span class="tt">${
  i === 0 ? `<b class="sn k${k}">${name}</b> ` : ''}${text}</span></div>`).join('')}</div>`;

window.SW.screens = {
  // P2: chips for the sources there are, groups by day, Import and Record.
  recordings: () => `<div class="sh"><h1>Recordings</h1><span class="nb">${icon('search', 26)}</span></div>
    <div class="chips"><span class="chip on">All 5</span><span class="chip">Voice recorder 3</span><span class="chip">Phone mic 1</span><span class="chip">Files 1</span></div>
    <div class="grp">Today</div>
    <div class="list">
      ${row('Supplier call, Bangkok', pill('p-run', 'Transcribing 63%'), 'Voice recorder', '09:25 · 18:04', 63)}
      ${row('Weekly planning', synced, 'Voice recorder', '09:00 · 31:55')}
      ${row('Voice note: contractor list', pill('p-run', 'Uploading'), 'Phone mic', '08:41 · 3:12')}
    </div>
    <div class="grp">This week</div>
    <div class="list">
      ${row('Candidate interview, backend', synced, 'Voice recorder', 'Thu · 09:00 · 58:40')}
      ${row('Lecture 6: Consensus and Raft', synced, 'Files', 'Wed · 09:00 · 1:21:05')}
    </div>
    <div class="fab"><span class="imp">${icon('import', 20)}Import</span><span class="rec"><span></span></span></div>
    ${tabs()}`,
  // P3: recording with the phone mic, English and Thai on.
  record: () => `${navBar('New recording')}
    <div class="recbody">
      <div class="recstate"><i></i>Recording</div>
      <div class="timer">12:47</div>
      ${wave()}
      <div class="recfoot">
        <span class="chip mic">${icon('mic', 18)}Phone microphone</span>
        <div class="langlabel">${icon('language', 16)}LANGUAGES</div>
        <div class="langs"><span class="chip on">${icon('check', 16)} English</span><span class="chip">Thai</span></div>
        <p class="hint">Tap to change. It applies from now on.</p>
      </div>
      <div class="recctl">
        <div><span class="side">${icon('pause', 24)}</span><small>Pause</small></div>
        <div><span class="stop"><span></span></span><small>Stop</small></div>
        <div><span class="side">${icon('bookmark', 24)}</span><small>Bookmark</small></div>
      </div>
    </div>`,
  // P4: a finished recording, the line being played highlighted, the player docked at the bottom.
  transcript: () => `${navBar('Weekly planning')}
    ${meta(synced)}
    ${rtabs('Transcript')}
    <div class="tx">
      ${line('11:24', 'The numbers from last week say about a third never finish the second screen.')}
      ${line('11:32', 'I think it’s the permissions prompt. We ask for the microphone before we’ve said why.')}
      ${line('11:47', 'Could we move it to when they first press record?', true)}
      ${line('11:52', 'Yes, and show one line of why above the button.')}
      ${line('12:01', 'What about people who only import files? They never need the mic.')}
      ${line('12:08', 'Then they never see the prompt at all. That’s the point.')}
      ${line('12:15', 'Fine. Second thing: the empty state on the web still says Notes.')}
    </div>
    ${dock('11:47', '20:08', 37)}`,
  // A finished recording on the server with its speakers named (what the app shows for Weekly planning): chips with
  // each person's share of the talking, the Clean and Raw switch, the lines in turns. The app marks no speaker You here.
  speakers: () => `${navBar('Weekly planning')}
    ${meta(synced)}
    <div class="rtabs"><span>Summary</span><span class="on cut">Transcript</span><span class="mode"><span class="seg"><b>Clean</b><i>Raw</i></span><em>Cleaned · Light ${icon('forward', 16)}</em></span></div>
    <div class="spkchips">
      <span class="chip sc">${sav(1, 'AM')}<b>Alex</b><em>24%</em></span>
      <span class="chip sc">${sav(2, 'PN')}<b>Priya</b><em>29%</em></span>
      <span class="chip sc">${sav(3, 'SL')}<b>Sam</b><em>24%</em></span>
      <span class="chip sc">${sav(4, 'LF')}<b>Lena</b><em>23%</em></span>
    </div>
    <div class="tx turns">
      ${spk(1, 'Alex Morgan', [['13:48', 'Next is the onboarding drop-off. Priya, you had numbers?']])}
      ${spk(2, 'Priya Nair', [['13:55', 'Yes. About a third never finish the second screen.'], ['14:03', 'Most of them leave on the microphone prompt, before we\'ve said why we need it.']])}
      ${spk(3, 'Sam Lee', [['14:12', 'I\'d move the prompt to the first time they press record.']])}
      ${spk(4, 'Lena Fischer', [['14:21', 'We\'d need new copy for the line above the button, though.']])}
      ${spk(3, 'Sam Lee', [['14:40', 'I can write that. Send me the screen and I\'ll have two options by Friday.']])}
      ${spk(1, 'Alex Morgan', [['14:52', 'Good. Sam makes the change, and we test both lines of copy next week.']])}
      ${spk(2, 'Priya Nair', [['15:06', 'I\'ll book five usability sessions for Tuesday.']])}
    </div>
    ${dock('0:00', '31:55', 0, true)}`,
  // P1: sign in to your own server.
  signin: (dark) => `<div class="sh"><h1 class="small">Sign in</h1></div>
    <div class="signin">
      <div class="hero"><img src="${logo(dark)}" alt=""><b>ScribeWorks</b>
        <p>Record anything. Transcribed on this phone, stored on your own server.</p></div>
      <div class="label">Your server</div>
      <div class="field">scribe.example.com</div>
      <div class="btn">Sign in</div>
      <p class="note">New accounts wait until an admin approves them.</p>
      <p class="note">No server? <span class="lnk">How to run one</span></p>
    </div>`,
};

// An iPhone frame (Dynamic Island) unless the page's body says data-frame="android" (a punch-hole camera).
window.SW.phone = (name, dark) => {
  const android = document.body.dataset.frame === 'android';
  return `<div class="phone-box${android ? ' android' : ''}"><div class="phone"><div class="app${dark ? ' dark' : ''}">
    <div class="sb"><span>9:41</span><b></b><span class="bat">5G<i></i></span></div><div class="scr">${SW.screens[name](dark)}</div></div></div></div>`;
};
// Zooms every 430 px phone drawing to the width its .phone-box gets from the set's CSS.
window.SW.fit = () => {
  for (const box of document.querySelectorAll('.phone-box')) box.firstElementChild.style.zoom = box.clientWidth / 430;
};
