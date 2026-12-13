// SPDX-License-Identifier: MIT
// Author: JoyRC
const MODES = [
  {id: 'normal', label: 'Normal', letter: 'N'},
  {id: 'paper', label: 'Paper', letter: 'P'},
  {id: 'inverted', label: 'Inverted', letter: 'I'},
  {id: 'smart-dark', label: 'Smart Dark', letter: 'SD'},
];
const STORAGE_KEY = 'readingMode';

export function initReadingModes(button, onChange) {
  let index = 0;
  let changed = false;
  const storage = chrome.storage;

  function apply(id) {
    if (id === 'night-paper') id = 'inverted';
    index = Math.max(0, MODES.findIndex(mode => mode.id === id));
    const mode = MODES[index];
    document.documentElement.dataset.readingMode = mode.id;
    button.textContent = mode.letter;
    button.title = 'Reading mode: ' + mode.label + '. Click to cycle (Alt+P).';
    button.setAttribute('aria-label', button.title);
    onChange?.(mode.id);
  }

  function cycle() {
    changed = true;
    apply(MODES[(index + 1) % MODES.length].id);
    storage?.local.set({[STORAGE_KEY]: MODES[index].id})
        .catch(error => console.warn('Could not save reading mode', error));
  }

  button.addEventListener('click', cycle);
  document.addEventListener('keydown', event => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.key.toLowerCase() !== 'p') return;
    event.preventDefault();
    if (!event.repeat) cycle();
  });
  apply('normal');
  storage?.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[STORAGE_KEY]) return;
    changed = true;
    // Apply the latest stored value if another viewer also changed its mode.
    storage.local.get(STORAGE_KEY).then(values => apply(values[STORAGE_KEY]))
        .catch(error => console.warn('Could not sync reading mode', error));
  });
  storage?.local.get(STORAGE_KEY).then(values => {
    if (!changed) apply(values[STORAGE_KEY]);
  }).catch(error => console.warn('Could not load reading mode', error));
}

export function paperGrain(pageNumber) {
  const seed = (pageNumber * 7919) % 65521;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">' +
      '<filter id="grain" color-interpolation-filters="sRGB">' +
      '<feTurbulence type="fractalNoise" baseFrequency=".68" numOctaves="3" seed="' +
      seed + '" stitchTiles="stitch"/></filter>' +
      '<rect width="256" height="256" filter="url(#grain)"/></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

export function paperWear(pageNumber) {
  let seed = Math.imul(pageNumber, 0x9e3779b1) >>> 0;
  function roll() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  const marks = [];
  const edge = roll() < .5 ? 0 : 100;
  if (roll() < .65) {
    const y = 8 + roll() * 84;
    marks.push(`<ellipse cx="${edge}" cy="${y}" rx="${2 + roll() * 7}"
        ry="${3 + roll() * 10}" fill="url(#stain)"/>`);
  }
  if (roll() < .32) {
    const x = 4 + roll() * 92;
    const y = 4 + roll() * 92;
    marks.push(`<ellipse cx="${x}" cy="${y}" rx=".7" ry=".45" fill="#77502b" opacity=".45"/>`);
  }
  let nick = '';
  if (roll() < .18) {
    const y = 5 + roll() * 88;
    const inward = edge === 0 ? 1 : -1;
    nick = `<path d="M${edge} ${y} l${inward * 1.1} .65
        l${inward * .7} .22 l${-inward * .55} .45 L${edge} ${y + 2.4} Z" fill="#343434"/>`;
  }
  function image(content) {
    if (!content) return 'none';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">' +
        '<defs><radialGradient id="stain"><stop stop-color="#996533" stop-opacity=".38"/>' +
        '<stop offset="1" stop-color="#996533" stop-opacity="0"/></radialGradient></defs>' +
        content + '</svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }
  const right = roll() < .5;
  const bottom = roll() < .5;
  const cornerX = right ? 100 : 0;
  const cornerY = bottom ? 100 : 0;
  const burn = roll() < .34
    ? `<ellipse cx="${cornerX}" cy="${cornerY}" rx="${6 + roll() * 7}" ry="${4 + roll() * 6}"
         fill="url(#scorch)"/><defs><radialGradient id="scorch">
         <stop stop-color="#391b0e" stop-opacity=".88"/><stop offset=".45" stop-color="#91390d" stop-opacity=".5"/>
         <stop offset="1" stop-color="#d99a49" stop-opacity="0"/></radialGradient></defs>`
    : '';
  const fold = roll() < .52
    ? `<g transform="translate(${cornerX} ${cornerY}) scale(${right ? -1 : 1} ${bottom ? -1 : 1})">
        <defs>
          <linearGradient id="crease" gradientUnits="userSpaceOnUse" x1="4" y1="3.5" x2="9" y2="8.5">
            <stop stop-color="#aa8b64" stop-opacity="0"/>
            <stop offset=".52" stop-color="#aa8b64" stop-opacity=".57"/>
            <stop offset="1" stop-color="#aa8b64" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="fold" gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="8.5" y2="8">
            <stop stop-color="#bfa784"/><stop offset=".6" stop-color="#e5d4b7"/>
            <stop offset="1" stop-color="#f6eddc"/>
          </linearGradient>
        </defs>
        <path d="M0 0H9L0 8Z" fill="#baa586" opacity=".33"/>
        <path d="M0 8L9 0Q8 4 9 8Q4 8 0 10Z" fill="url(#crease)"/>
        <path d="M0 8L9 0Q8 3.5 8.2 7.4Q4.2 7 0 8Z" fill="url(#fold)"/>
        <path d="M.3 7.8L8.8 .25" fill="none" stroke="#b09a7b" stroke-width=".13"/>
      </g>`
    : '';
  return {marks: image(marks.join('')), nick: image(nick), burn: image(burn), fold: image(fold)};
}
