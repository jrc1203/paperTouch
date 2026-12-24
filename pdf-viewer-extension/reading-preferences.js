// SPDX-License-Identifier: MIT
// Author: JoyRC
export async function progressKey(originalUrl) {
  const url = new URL(originalUrl);
  url.hash = '';
  // Keep the file identity without storing its raw path or URL.
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url.href));
  const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0'));
  return 'pdf-progress:' + hex.join('');
}

const settings = [
    {id: 'paper-tint', key: 'paperTint', css: '--paper-tint', fallback: 100},
    {id: 'paper-grain', key: 'paperGrain', css: '--paper-grain-opacity', fallback: 22},
    {id: 'paper-marks', key: 'paperMarks', css: '--paper-marks-opacity', fallback: 25},
    {id: 'paper-nicks', key: 'paperNicks', css: '--paper-nicks-opacity', fallback: 30},
    {id: 'paper-burn', key: 'paperBurn', css: '--paper-burn-opacity', fallback: 6},
    {id: 'paper-fold', key: 'paperFold', css: '--paper-fold-opacity', fallback: 0},
  ];

export function watchPaperAppearance() {
  function apply({css, fallback}, value) {
    document.documentElement.style.setProperty(css, (Number.isFinite(value) ? value : fallback) / 100);
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const setting of settings) {
      if (changes[setting.key]) apply(setting, changes[setting.key].newValue);
    }
  });
  chrome.storage.local.get(settings.map(({key}) => key)).then(values => {
    for (const setting of settings) apply(setting, values[setting.key]);
  }).catch(console.warn);
}

export function matchingPaperPreset(values, presets) {
  return Object.keys(presets).find(name => presets[name].length === values.length &&
    presets[name].every((value, index) => value === values[index])) ?? null;
}

export function initPaperSettings(panel, activatePaper) {
  const storage = chrome.storage.local;
  const resetControls = [];
  const inputs = settings.map(({id}) => panel.querySelector('#' + id));
  const presetButtons = [...panel.querySelectorAll('[data-paper-preset]')];
  function showPreset() {
    const name = matchingPaperPreset(inputs.map(input => input.valueAsNumber), presets);
    for (const button of presetButtons) button.setAttribute('aria-pressed', String(button.dataset.paperPreset === name));
  }
  for (const {id, key, fallback} of settings) {
    const input = panel.querySelector('#' + id);
    const output = panel.querySelector('output[for="' + input.id + '"]');
    let edited = false;
    function apply(value) {
      input.value = Number.isFinite(value) ? value : fallback;
      output.value = input.value + '%';
      showPreset();
    }
    resetControls.push(value => {
      edited = true;
      apply(value);
    });
    input.addEventListener('input', () => {
      edited = true;
      apply(input.valueAsNumber);
    });
    input.addEventListener('change', () => {
      storage.set({[key]: input.valueAsNumber})
          .catch(error => console.warn('Could not save paper setting', error));
    });
    storage.get(key).then(values => {
      if (!edited) apply(values[key]);
    }).catch(error => console.warn('Could not load paper setting', error));
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[key]) apply(changes[key].newValue);
    });
  }
  const presets = {
    clean: [65, 10, 0, 0, 0, 0],
    warm: settings.map(({fallback}) => fallback),
    aged: [125, 38, 70, 65, 22, 12],
  };
  function applyPreset(values) {
    resetControls.forEach((apply, index) => apply(values[index]));
    storage.set(Object.fromEntries(settings.map(({key}, index) => [key, values[index]])))
        .catch(error => console.warn('Could not save paper preset', error));
  }
  showPreset();
  for (const button of presetButtons) {
    button.addEventListener('click', () => {
      applyPreset(presets[button.dataset.paperPreset]);
      activatePaper();
    });
  }
  panel.querySelector('#paper-defaults').addEventListener('click', () => applyPreset(presets.warm));
}
