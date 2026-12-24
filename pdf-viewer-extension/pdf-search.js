// SPDX-License-Identifier: MIT
// Author: JoyRC
import {SearchIndex} from './pdf-search-index.js';
export function createSearch({records, activeRenders, getEngine, goToPage, setPresentationToolbarHidden}) {
  const findBar = document.querySelector('#find-bar');
  const findQuery = document.querySelector('#find-query');
  const findCount = document.querySelector('#find-count');

  const findButton = document.querySelector('#show-find');

  const index = new SearchIndex();
  const pendingPages = new Map();
  let searchIndex = -1;
  let searching = false;
  let searchTimer;
  let searchController;
  let query = '';
  let navigation = 0;

  async function matchesFor(pageNumber, signal) {
    const cached = index.get(pageNumber);
    if (cached) return cached;
    if (pageNumber >= index.ends.length ||
        index.ends[pageNumber] === index.ends[pageNumber - 1]) return [];
    if (!pendingPages.has(pageNumber)) {
      const pending = getEngine().searchPage(query, pageNumber, {signal}).then(matches => {
        if (!signal.aborted) index.remember(pageNumber, matches);
        return matches;
      }).finally(() => {
        if (pendingPages.get(pageNumber) === pending) pendingPages.delete(pageNumber);
      });
      pendingPages.set(pageNumber, pending);
    }
    return pendingPages.get(pageNumber);
  }

  async function applyHighlights(page) {
    const active = activeRenders.get(page);
    if (!active?.textDivs) return;
    const signal = searchController?.signal;
    if (!signal || signal.aborted || !query) {
      active.highlights.replaceChildren();
      return;
    }
    const pageNumber = records.get(page).pageNumber;
    let matches;
    try { matches = await matchesFor(pageNumber, signal); }
    catch (error) {
      if (!signal.aborted) console.warn('Could not load search highlights', error);
      return;
    }
    if (signal.aborted || activeRenders.get(page) !== active) return;
    const selected = index.position(searchIndex);
    const bounds = page.getBoundingClientRect();
    const boxes = document.createDocumentFragment();
    for (const [offset, match] of matches.entries()) {
      for (const segment of match.segments) {
        const node = active.textDivs[segment.index]?.firstChild;
        if (!node || segment.end > node.length) continue;
        const range = document.createRange();
        range.setStart(node, segment.start);
        range.setEnd(node, segment.end);
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue;
          const box = document.createElement('span');
          box.className = 'search-hit';
          if (selected?.page === pageNumber && selected.offset === offset) box.classList.add('current');
          box.style.left = (rect.left - bounds.left) + 'px';
          box.style.top = (rect.top - bounds.top) + 'px';
          box.style.width = rect.width + 'px';
          box.style.height = rect.height + 'px';
          boxes.append(box);
        }
      }
    }
    active.highlights.replaceChildren(boxes);
  }

  async function navigateMatch(target) {
    if (!index.count) return;
    searchIndex = (target + index.count) % index.count;
    const position = index.position(searchIndex);
    const request = ++navigation;
    const page = goToPage(position.page);
    updateCount();
    for (const page of activeRenders.keys()) applyHighlights(page);
    const active = activeRenders.get(page);
    await active?.ready;
    if (findBar.hidden || request !== navigation || activeRenders.get(page) !== active) return;
    await applyHighlights(page);
    if (request === navigation) active?.highlights.querySelector('.current')
      ?.scrollIntoView({block:'center', inline:'nearest'});
  }

  function updateCount() {
    findCount.textContent = (searchIndex < 0 ? 0 : searchIndex + 1) + ' / ' +
      index.count + (searching ? '...' : '');
  }

  async function runSearch(signal) {
    query = findQuery.value.trim();
    if (!query || !records.size) return;
    searching = true;
    updateCount();
    await getEngine().search(query, {signal, onPage(pageNumber, matches) {
      if (signal.aborted) return;
      index.add(pageNumber, matches);
      if (!matches.length) return;
      updateCount();
      for (const [page] of activeRenders) {
        if (records.get(page)?.pageNumber === pageNumber) applyHighlights(page);
      }
      if (searchIndex < 0) navigateMatch(0).catch(() => {});
    }});
    if (signal.aborted) return;
    searching = false;
    updateCount();
  }

  function resetSearch() {
    clearTimeout(searchTimer);
    searchController?.abort();
    navigation++;
    searching = false;
    query = '';
    index.clear();
    pendingPages.clear();
    searchIndex = -1;
    findCount.textContent = '0 / 0';
    for (const active of activeRenders.values()) active.highlights.replaceChildren();
  }

  function placeFind() {
    if (findBar.hidden) return;
    const anchor = findButton.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - findBar.offsetWidth - 8,
        (anchor.left + anchor.right - findBar.offsetWidth) / 2));
    findBar.style.left = `${left}px`;
    findBar.style.top = `${Math.max(anchor.bottom + 7, 8)}px`;
  }

  function setFindOpen(open, returnFocus = false) {
    if (open) setPresentationToolbarHidden(false);
    findBar.hidden = !open;
    findButton.setAttribute('aria-expanded', String(open));
    if (open) {
      placeFind();
      findQuery.focus();
      if (findQuery.value.trim()) scheduleSearch();
    } else {
      resetSearch();
      if (returnFocus) findButton.focus();
    }
  }

  findButton.addEventListener('click', () => setFindOpen(findBar.hidden));
  document.querySelector('#close-find').addEventListener('click', () => setFindOpen(false, true));

  document.querySelector('#find-next').addEventListener('click', () => navigateMatch(searchIndex + 1).catch(console.warn));
  document.querySelector('#find-previous').addEventListener('click', () => navigateMatch(searchIndex - 1).catch(console.warn));
  function scheduleSearch() {
    resetSearch();
    searchController = new AbortController();
    const {signal} = searchController;
    searchTimer = setTimeout(() => runSearch(signal).catch(error => {
      if (!signal.aborted) {
        searching = false;
        findCount.textContent = 'Search failed';
        console.warn('PDF search failed', error);
      }
    }), 200);
  }
  findQuery.addEventListener('input', scheduleSearch);
  findQuery.addEventListener('keydown', event => {
    if (event.key === 'Enter') navigateMatch(searchIndex + (event.shiftKey ? -1 : 1)).catch(console.warn);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setFindOpen(false, true);
    }
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      setFindOpen(true);
      findQuery.select();
    }
  });

  function dispose() {
    clearTimeout(searchTimer);
    searchController?.abort();
  }
  return {applyHighlights, findBar, placeFind, setFindOpen, dispose};
}
