// The phone screens drawn as HTML from the SCR-2 v1 and SCR-5 mock-ups, with neutral sample data. Returns the markup
// of one phone. Sources are only the phone's mic ("Phone"), imported files ("Files") and audio shared in ("Shared").
window.SW = window.SW || {};

// The mock-ups' icons (design/scr-2-v1 sprite), 24 x 24 strokes.
const ICONS = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M10 13v4M14 12v5M12 11v7"/>',
  share: '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" stroke-width="2.2"/>',
  plug: '<path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
};
const icon = (name, small) => `<svg class="i${small ? ' s' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const SOURCE_ICON = { Phone: 'mic', Files: 'file', Shared: 'share' };
const tabs = () => `<div class="tb"><span class="on">${icon('list')}Recordings</span><span>${icon('plug')}Sources</span><span>${icon('gear')}Settings</span></div>`;
const synced = `<span class="pill p-ok">${icon('check', true)}Synced</span>`;
const row = (title, pill, source, when, length, progress) => `<div class="row"><span class="t">${title}</span>${pill}
  <span class="m">${icon(SOURCE_ICON[source], true)}${source}<span class="dotsep">${when}</span><span class="dotsep num">${length}</span></span>
  ${progress ? `<div class="bar"><i style="width:${progress}%"></i></div>` : ''}</div>`;
const line = (ts, text, cur) => `<div class="seg-l${cur ? ' cur' : ''}"><span class="ts">${ts}</span><span>${text}</span></div>`;
const backBar = (title) => `<div class="ab back"><span class="ico">${icon('back')}</span><h1>${title}</h1><span class="ico">${icon('more')}</span></div>`;
const player = (at, left, done) => `<div class="player"><span class="pb">${icon('pause')}</span>
  <div class="scrub"><i style="width:${done}%"></i><b style="left:${done}%"></b></div>
  <div class="ptime"><span>${at}</span><span>-${left}</span></div></div>`;
// The level meter of P3: loud bars so far, quiet ones still to come.
const WAVE = [14, 30, 46, 22, 58, 34, 18, 42, 66, 38, 14, 26, 50, 30, 10, 22, 54, 74, 46, 26, 38, 18];
const wave = () => `<svg class="wave" viewBox="0 0 280 90" width="100%" aria-hidden="true">
  <g fill="var(--color-signal)">${WAVE.map((h, i) => `<rect x="${2 + i * 8}" y="${45 - h / 2}" width="4" height="${h}" rx="2"/>`).join('')}</g>
  <g fill="var(--color-edge-strong)">${Array.from({ length: 13 }, (_, i) => `<rect x="${178 + i * 8}" y="42" width="4" height="6" rx="2"/>`).join('')}</g></svg>`;
const GOOGLE = '<svg class="gmark" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const logo = (dark) => `../../../design/brand/logo/${dark ? 'mark-dark' : 'mark'}.svg`;

window.SW.screens = {
  // P2 without the device card: chips for the sources there are, a Today and a This week group, Import and Record.
  recordings: () => `<div class="ab"><h1>Recordings</h1><span class="ico">${icon('search')}</span></div>
    <div class="body">
      <div class="chips"><span class="chip on">All <i>42</i></span><span class="chip">Phone <i>27</i></span><span class="chip">Shared <i>9</i></span><span class="chip">Files <i>6</i></span></div>
      <div class="grp">Today</div>
      <div class="list">
        ${row('Weekly team sync', '<span class="pill p-run">Transcribing 63%</span>', 'Phone', '10:02', '00:42:18', 63)}
        ${row('Voice memo: garden ideas', '<span class="pill p-run">Uploading</span>', 'Phone', '08:41', '00:03:12')}
        ${row('Call with the landlord', '<span class="pill p-wait">Queued</span>', 'Shared', '07:15', '00:18:04')}
      </div>
      <div class="grp">This week</div>
      <div class="list">
        ${row('Customer call: renewal', synced, 'Shared', 'Thu', '00:24:44')}
        ${row('Interview: backend role', synced, 'Phone', 'Wed', '00:58:40')}
        ${row('Lecture 6: Consensus', synced, 'Files', 'Tue', '01:21:05')}
      </div>
    </div>
    <div class="fab"><span class="imp">${icon('file', true)}Import</span><span class="rec"><span></span></span></div>
    ${tabs()}`,
  // P3: recording with the phone mic.
  record: () => `<div class="ab back"><span class="ico">${icon('back')}</span><h1>New recording</h1></div>
    <div class="recbody">
      <div class="recstate"><i></i>Recording</div>
      <div class="timer">00:12:47</div>
      ${wave()}
      <div style="align-self:end; display:grid; gap:8px; justify-items:center">
        <span class="chip" style="font-weight:500">${icon('mic', true)}Phone microphone</span>
        <p class="note">Saved on the phone as you go, so a crash or a call never loses it.<br>Transcribing starts when you stop.</p>
      </div>
      <div class="recctl">
        <div><span class="side">${icon('pause')}</span><small>Pause</small></div>
        <div><span class="stop"><span></span></span><small>Stop</small></div>
        <div><span class="side">${icon('edit')}</span><small>Title</small></div>
      </div>
    </div>`,
  // P4: a recording on the phone, the line being played highlighted.
  transcript: () => `${backBar('Weekly team sync')}
    <div class="body">
      <div class="rmeta"><span class="src">${icon('mic', true)}Phone</span><span>Today 10:02</span><span class="num">00:42:18</span>${synced}</div>
      ${player('00:11:52', '00:30:26', 28)}
      <div class="tx">
        ${line('00:11:24', 'The numbers from last week say about a third never finish the second screen.')}
        ${line('00:11:32', 'I think it’s the permissions prompt. We ask for the microphone before we’ve said why.')}
        ${line('00:11:47', 'Could we move it to when they first press record?', true)}
        ${line('00:11:52', 'Yes, and show one line of why above the button.')}
        ${line('00:12:01', 'What about people who only import files? They never need the mic.')}
        ${line('00:12:08', 'Then they never see the prompt at all. That’s the point.')}
        ${line('00:12:15', 'Fine. Second thing: the empty state on the web still says Notes.')}
      </div>
    </div>
    ${tabs()}`,
  // SCR-5 P10: speaker chips with their share of talk time, the transcript in turns, one speaker still to name.
  speakers: () => `${backBar('Weekly planning')}
    <div class="body">
      <div class="rmeta"><span class="src">${icon('mic', true)}Phone</span><span>Wed 10:00</span><span class="num">00:31:55</span>${synced}</div>
      ${player('00:14:52', '00:17:03', 47)}
      <div class="pspk">
        <span class="chip k1"><span class="sav">S</span>Sam <span class="num">37%</span></span>
        <span class="chip k2"><span class="sav">M</span>Mara <span class="num">28%</span></span>
        <span class="chip k3"><span class="sav">D</span>Dev <span class="num">25%</span></span>
        <span class="chip k4"><span class="sav">4</span><i style="opacity:1; font-style:italic">Speaker 4</i></span>
      </div>
      <div class="tx">
        <div class="pturn k2"><div class="pturn-h"><span class="sav">M</span><span class="sname">Mara</span></div>
          ${line('00:14:03', 'Most of them leave on the microphone prompt.')}
          ${line('00:14:12', 'I’d move it to the first time they press record.')}</div>
        <div class="pturn k3"><div class="pturn-h"><span class="sav">D</span><span class="sname">Dev</span></div>
          ${line('00:14:21', 'That’s a small change. I can do it this sprint.')}</div>
        <div class="pturn k4"><div class="pturn-h"><span class="sav">4</span><span class="sname un">Speaker 4</span><span class="lnk" style="font-size:12px">Lena? Confirm</span></div>
          ${line('00:14:40', 'I can write that. Two options by Friday.')}</div>
        <div class="pturn k1"><div class="pturn-h"><span class="sav">S</span><span class="sname">Sam</span></div>
          ${line('00:14:52', 'Good. Dev makes the change, and we test both lines next week.', true)}</div>
      </div>
    </div>
    ${tabs()}`,
  // P1: sign in to your own server.
  signin: (dark) => `<div class="signin">
      <div class="hero"><img src="${logo(dark)}" alt=""><b>ScribeWorks</b>
        <p>Record anything. Transcribed on this phone, kept on your own server.</p></div>
      <div class="label">Your server</div>
      <div class="field">scribe.example.com</div>
      <div class="btn btn-p">${GOOGLE}Continue with Google</div>
      <p class="note" style="text-align:center">New accounts wait until an admin approves them.<br>No server? <span class="lnk">How to run one</span></p>
    </div>`,
};

// An iPhone frame (Dynamic Island) unless the page's body says data-frame="android" (a punch-hole camera).
window.SW.phone = (name, dark) => {
  const android = document.body.dataset.frame === 'android';
  return `<div class="phone-box${android ? ' android' : ''}"><div class="phone"><div class="app${dark ? ' dark' : ''}">
    <div class="sb"><span>9:41</span><b></b><span class="bat">5G<i></i></span></div>${SW.screens[name](dark)}</div></div></div>`;
};
// Zooms every 340 px phone drawing to the width its .phone-box gets from the set's CSS.
window.SW.fit = () => {
  for (const box of document.querySelectorAll('.phone-box')) box.firstElementChild.style.zoom = box.clientWidth / 340;
};
