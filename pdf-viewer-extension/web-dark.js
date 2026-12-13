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
  let appliedTheme;
  let fixesKey;
  let cachedFixes;

  function matchesPattern(pattern, url) {
    if (pattern === '*') return true;
    if (pattern.startsWith('/') && pattern.endsWith('/')) {
      try { return new RegExp(pattern.slice(1,-1)).test(url.href); }
      catch { return false; }
    }
    const exactHost = pattern.startsWith('^');
    const exactPath = pattern.endsWith('$');
    const parts = pattern.replace(/^\^|\$$/g,'').match(/^(?:(https?):\/\/)?([^/]+)(\/.*)?$/i);
    if (!parts) return false;
    const [, protocol, host, path] = parts;
    if (protocol && url.protocol !== protocol.toLowerCase() + ':') return false;
    const escape = value => value.replace(/[.+?^${}()|[\]\\]/g,'\\$&');
    const hostPattern = host.split('*').map(escape).join('[^.]*');
    const hostname = host.includes(':') ? url.host : url.hostname;
    if (!new RegExp(`^${exactHost ? '' : '(?:[^.]+\\.)*'}${hostPattern}$`,'i').test(hostname)) return false;
    if (!path) return !exactPath || url.pathname === '/';
    const pathPattern = path.split('*').map(escape).join('.*');
    return new RegExp(`^${pathPattern}${exactPath ? '$' : '(?:/|$)'}`).test(url.pathname);
  }

  function siteFixes(mode) {
    const key = location.href + '\n' + mode;
    if (key === fixesKey) return cachedFixes;
    const fixes = {disableStyleSheetsProxy:true, disableCustomElementRegistryProxy:true};
    const [common, ...entries] = globalThis.paperTouchUpstreamFixes ?? [];
    const url = new URL(location.href);
    let selected;
    let specificity = 0;
    for (const entry of entries) {
      for (const pattern of entry.urls) {
        if (pattern.length > specificity && matchesPattern(pattern,url)) {
          selected = entry;
          specificity = pattern.length;
        }
      }
    }
    for (const key of ['invert','ignoreInlineStyle','ignoreImageAnalysis','ignoreCSSUrl']) {
      fixes[key] = [...new Set([...(common?.[key] ?? []), ...(selected?.[key] ?? [])])];
    }
    fixes.css = [common?.css, selected?.css].filter(Boolean).join('\n');
    const host = location.hostname;
    if (host === 'wikipedia.org' || host.endsWith('.wikipedia.org')) {
      fixes.invert.push(
        'img[resource$="X_(formerly_Twitter)_logo_late_2025.svg"]',
        'img[src*="X_%28formerly_Twitter%29_logo_late_2025.svg"]');
    }
    if (mode === 1 && /^(?:www\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host)) {
      // Transparent artwork in the image preview needs a light backing.
      fixes.css += '\nimg.iPVvYb { background-color: #f5f5f5 !important; }';
    }
    fixesKey = key;
    cachedFixes = fixes;
    return cachedFixes;
  }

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
      const sanitized = sanitize(settings);
      const fingerprint = location.href + JSON.stringify(sanitized);
      if (enabled && appliedTheme === fingerprint) return;
      const {followSystem,...theme} = sanitized;
      const fixes = siteFixes(theme.mode);
      if (followingSystem && !followSystem) reader.auto(false);
      if (followSystem) reader.auto(theme,fixes);
      else reader.enable(theme,fixes);
      followingSystem = followSystem;
      enabled = true;
      appliedTheme = fingerprint;
    },
    stop() {
      if (!enabled) return;
      if (followingSystem) reader.auto(false);
      else reader.disable();
      followingSystem = enabled = false;
    },
  };
})();
