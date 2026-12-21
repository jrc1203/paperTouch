// SPDX-License-Identifier: MIT
// Author: JoyRC
export function createSearch({records, activeRenders, getEngine, goToPage, setPresentationToolbarHidden}) {
  const findBar = document.querySelector('#find-bar');
  const findQuery = document.querySelector('#find-query');
  const findCount = document.querySelector('#find-count');

  const findButton = document.querySelector('#show-find');

  let searchMatches = [];
  let searchIndex = -1;
  let searchTimer;
  let searchController;
  let matchesByPage = new Map();

  function applyHighlights(page) {
    const active = activeRenders.get(page);
    if (!active?.textDivs) return;
    const bounds = page.getBoundingClientRect();
    const boxes = document.createDocumentFragment();
    for (const match of matchesByPage.get(records.get(page).pageNumber) || []) {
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
          if (match === searchMatches[searchIndex]) box.classList.add('current');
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

  async function navigateMatch(index) {
    if (!searchMatches.length) return;
    searchIndex = (index + searchMatches.length) % searchMatches.length;
    const match = searchMatches[searchIndex];
    const page = goToPage(match.pageNumber);
    findCount.textContent = `${searchIndex + 1} / ${searchMatches.length}`;
    for (const page of activeRenders.keys()) applyHighlights(page);
    const active = activeRenders.get(page);
    await active?.ready;
    if (findBar.hidden || searchMatches[searchIndex] !== match ||
        activeRenders.get(page) !== active) return;
    active?.highlights.querySelector('.current')?.scrollIntoView({block: 'center', inline: 'nearest'});
  }

  async function runSearch(signal) {
    const query = findQuery.value.trim();
    if (!query || !records.size) return;
    findCount.textContent = 'Searchingâ€¦';
    const results = await getEngine().search(query, {signal});
    if (signal.aborted) return;
    searchMatches = results;
    for (const match of results) {
      if (!matchesByPage.has(match.pageNumber)) matchesByPage.set(match.pageNumber, []);
      matchesByPage.get(match.pageNumber).push(match);
    }
    searchIndex = searchMatches.length ? 0 : -1;
    findCount.textContent = searchMatches.length ? `1 / ${searchMatches.length}` : '0 / 0';
    for (const page of activeRenders.keys()) applyHighlights(page);
    if (searchIndex >= 0) await navigateMatch(0);
  }

  function resetSearch() {
    clearTimeout(searchTimer);
    searchController?.abort();
    searchMatches = [];
    matchesByPage.clear();
    searchIndex = -1;
    findCount.textContent = '0 / 0';
    for (const page of activeRenders.keys()) applyHighlights(page);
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

  document.querySelector('#find-next').addEventListener('click', () => navigateMatch(searchIndex + 1));
  document.querySelector('#find-previous').addEventListener('click', () => navigateMatch(searchIndex - 1));
  function scheduleSearch() {
    resetSearch();
    searchController = new AbortController();
    const {signal} = searchController;
    searchTimer = setTimeout(() => runSearch(signal).catch(error => {
      if (!signal.aborted) {
        findCount.textContent = 'Search failed';
        console.warn('PDF search failed', error);
      }
    }), 200);
  }
  findQuery.addEventListener('input', scheduleSearch);
  findQuery.addEventListener('keydown', event => {
    if (event.key === 'Enter') navigateMatch(searchIndex + (event.shiftKey ? -1 : 1));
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
