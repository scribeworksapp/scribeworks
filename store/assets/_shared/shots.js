// The five store screenshots, in caption order (C3 of the SCR-516 plan). A set's asset.html loads this and sets the
// sizes in CSS. Dark marks the screens drawn in the dark theme.
const SHOTS = [
  ['1-recordings', 'recordings', false, 'Every recording in one list.', "From the phone's mic or shared in from any app."],
  ['2-record', 'record', false, 'Record with one tap.', 'A level meter shows it is listening.'],
  ['3-transcript', 'transcript', false, 'Transcribed on your phone.', 'Then kept on your own server.'],
  ['4-speakers', 'speakers', true, 'See who said what.', 'Speakers are found for you; name them once.'],
  ['5-sign-in', 'signin', false, 'Your server, your data.', 'Sign in to your own ScribeWorks server.'],
];
document.body.innerHTML = SHOTS.map(([id, screen, dark, title, sub]) =>
  `<section class="shot" data-shot="${id}"><div class="head"><h2>${title}</h2><p>${sub}</p></div>${SW.phone(screen, dark)}</section>`).join('');
SW.fit();
