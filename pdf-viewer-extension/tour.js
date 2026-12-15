// SPDX-License-Identifier: MIT
// Author: JoyRC
const steps = [
  ['#start-tour', 'Welcome to paperTouch', 'Pin it from Chrome’s Extensions menu. Click the pinned icon on a webpage to open reading controls. On a PDF, click the same icon for PDF reading modes. Find and markup stay in the viewer toolbar.'],
  ['#try-paper', 'Change how a page looks', 'Try Paper on the sample. Click the extension icon to choose a reading mode on a webpage or PDF.'],
  ['#try-markup', 'Mark up what you read', 'Try a highlight here. In a PDF, open the sketch tool and choose the pen, highlighter, or note. On a webpage, select Show markup toolbar. Use Save in the tray to export your work.'],
  ['#appearance', 'Make Dark mode yours', 'Adjust colors and fonts here. On a site with its own theme, choose Normal if you prefer the original appearance.'],
  ['#schedule', 'Choose an update reminder', 'Pick weekly, monthly, quarterly, or never. A reminder stays on your device.'],
  ['#check-now', 'Check for a new version', 'First choose the same folder you loaded in Chrome. Check for updates asks before connecting to GitHub. After installing an update, reload the extension in Chrome or restart the browser.'],
];

const card = document.querySelector('#tour-card');
const demo = document.querySelector('#tour-demo');
const start = document.querySelector('#start-tour');
const title = document.querySelector('#tour-title');
const next = document.querySelector('#tour-next');
const back = document.querySelector('#tour-back');
let step = 0;
let target;

function position() {
  if (card.hidden) return;
  const anchor = demo.hidden ? target : demo;
  const rect = anchor.getBoundingClientRect();
  const gap = 12;
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  const sideways = rect.right + gap + width <= innerWidth - gap;
  const left = sideways ? rect.right + gap : rect.left;
  const top = sideways ? rect.top :
    rect.bottom + gap + height < innerHeight ? rect.bottom + gap : rect.top - gap - height;
  card.style.left = Math.max(gap, Math.min(left, innerWidth - width - gap)) + 'px';
  card.style.top = Math.max(gap, Math.min(top, innerHeight - height - gap)) + 'px';
}

function show(index) {
  step = index;
  target?.classList.remove('tour-target');
  const [selector, heading, copy] = steps[index];
  demo.hidden = index !== 1 && index !== 2;
  target = document.querySelector(selector);
  target.classList.add('tour-target');
  document.querySelector('#tour-count').textContent = (index + 1) + ' / ' + steps.length;
  title.textContent = heading;
  document.querySelector('#tour-copy').textContent = copy;
  back.disabled = index === 0;
  next.textContent = index === steps.length - 1 ? 'Done' : 'Next';
  card.hidden = false;
  target.scrollIntoView({block:'center', behavior:'instant'});
  position();
  title.focus({preventScroll:true});
}

function close() {
  card.hidden = true;
  demo.hidden = true;
  target.classList.remove('tour-target');
  start.focus();
}

start.addEventListener('click', () => show(0));
back.addEventListener('click', () => show(step - 1));
next.addEventListener('click', () => step === steps.length - 1 ? close() : show(step + 1));
document.querySelector('#tour-close').addEventListener('click', close);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !card.hidden) close();
});
window.addEventListener('resize', position);
window.addEventListener('scroll', position, {passive:true});
for (const [id, effect] of [['try-paper','paper'], ['try-markup','highlight']]) {
  const button = document.getElementById(id);
  button.addEventListener('click', () => {
    const active = document.querySelector('#tour-sample').classList.toggle(effect);
    button.setAttribute('aria-pressed', String(active));
  });
}
if (new URLSearchParams(location.search).get('tour') === '1') {
  history.replaceState(null, '', location.pathname);
  show(0);
}
