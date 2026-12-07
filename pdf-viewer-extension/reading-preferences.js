export async function progressKey(originalUrl) {
  const url = new URL(originalUrl);
  url.hash = '';
  // Keep the file identity without storing its raw path or URL.
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url.href));
  const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0'));
  return 'pdf-progress:' + hex.join('');
}

export function initPaperSettings(panel) {
  const settings = [
    {input: panel.querySelector('#paper-tint'), key: 'paperTint', css: '--paper-tint', fallback: 100},
    {input: panel.querySelector('#paper-grain'), key: 'paperGrain', css: '--paper-grain-opacity', fallback: 16},
  ];
  const storage = chrome.storage.local;
  for (const {input, key, css, fallback} of settings) {
    const output = panel.querySelector('output[for="' + input.id + '"]');
    let edited = false;
    function apply(value) {
      input.value = Number.isFinite(value) ? value : fallback;
      output.value = input.value + '%';
      document.documentElement.style.setProperty(css, input.valueAsNumber / 100);
    }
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
}
