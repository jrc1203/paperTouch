// SPDX-License-Identifier: MIT
// Author: JoyRC
(() => {
  if (globalThis.paperTouchDark) return;
  const defaults = Object.freeze({
    mode:1, brightness:100, contrast:100, sepia:0, grayscale:0,
    darkSchemeBackgroundColor:'#181a1b', darkSchemeTextColor:'#e8e6e3',
    lightSchemeBackgroundColor:'#dcdad7', lightSchemeTextColor:'#181a1b',
    useFont:false, fontFamily:'system-ui', textStroke:0,
    scrollbarColor:'auto', selectionColor:'auto', styleSystemControls:true, followSystem:false,
  });
  const numbers = {mode:[0,1], brightness:[50,150], contrast:[50,150], sepia:[0,100],
    grayscale:[0,100], textStroke:[0,1]};
  const fonts = ['system-ui', 'Arial', 'Georgia', 'Verdana', 'monospace'];
  const color = /^#[0-9a-f]{6}$/i;
  const reader = globalThis.DarkReader;
  reader?.setFetchMethod(url => {
    const resource = new URL(url, location.href);
    if (!['http:', 'https:'].includes(resource.protocol)) throw new Error('Unsupported theme resource URL.');
    return fetch(resource.href,{credentials:'omit',referrerPolicy:'no-referrer'});
  });
  let followingSystem = false;
  let enabled = false;

  function sanitize(input) {
    const theme = {...defaults};
    for (const [key, initial] of Object.entries(defaults)) {
      const value = input?.[key];
      if (key in numbers && Number.isFinite(value)) {
        const [min,max] = numbers[key];
        theme[key] = Math.min(max,Math.max(min,key === 'mode' ? Math.round(value) : value));
      } else if (typeof initial === 'boolean' && typeof value === 'boolean') {
        theme[key] = value;
      } else if (key === 'fontFamily' ? fonts.includes(value) :
          typeof value === 'string' && (/Color$/.test(key) && color.test(value) ||
            ['scrollbarColor','selectionColor'].includes(key) && value === 'auto')) {
        theme[key] = value;
      }
    }
    return theme;
  }

  globalThis.paperTouchDark = {
    defaults, sanitize,
    apply(settings) {
      if (!reader) throw new Error('The bundled dark theme engine could not load.');
      const {followSystem,...theme} = sanitize(settings);
      const fixes = {disableStyleSheetsProxy:true, disableCustomElementRegistryProxy:true};
      if (followingSystem && !followSystem) reader.auto(false);
      if (followSystem) reader.auto(theme,fixes);
      else reader.enable(theme,fixes);
      followingSystem = followSystem;
      enabled = true;
    },
    stop() {
      if (!enabled) return;
      if (followingSystem) reader.auto(false);
      else reader.disable();
      followingSystem = enabled = false;
    },
  };
})();
