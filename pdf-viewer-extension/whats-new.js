// SPDX-License-Identifier: MIT
// Author: JoyRC
import {compareVersions} from './update-source.js';

// Add the next version and its user-facing changes here before tagging.
const releases = [
  ['0.1.70', ['Turn on the optional reading underline from the PDF menu. Move it with the pointer or Alt + Up/Down.',
    'Text reading view now remembers text size, line spacing and reading order.',
    'PDF pen and highlighter colors and thicknesses are remembered. Paper presets show their active state.',
    'Keyboard navigation includes a skip-to-pages control, clearer focus, and reduced-motion support.']],
  ['0.1.69', ['Search shows results as pages are indexed and zoom retains the previous image while repainting.',
    'Text reading view, local English OCR for scanned pages, and Markdown export from My Marks are available.',
    'The webpage dark theme engine loads only when dark mode is needed.']],
  ['0.1.68', ['Fit Width and Fit Page now adapt when the PDF window is resized.',
    'Document Properties displays punctuation and page dimensions correctly.']],
  ['0.1.67', ['PDF text highlighting shows the highlighter beside the caret.',
    'Pen color follows the selected ink. The eraser offers five visual area sizes.']],
  ['0.1.66', ['Navigate using printed PDF page labels. Enter # before a physical page number to jump by file position.',
    'Inactive PDF pages release rendering resources after their work settles.']],
  ['0.1.65', ['PDF search retains a bounded amount of extracted text and clears it when the document closes.']],
  ['0.1.64', ['Print preview waits for every prepared page to decode.',
    'Search and print status messages display their punctuation correctly.']],
  ['0.1.63', ['PDF laser marks follow their pages and fade independently.',
    'PDF paper grain uses the webpage texture scale while retaining page wear controls.']],
  ['0.1.62', ['Enable or pause paperTouch per website without losing its reading mode.',
    'Choose Global or This website with the compact switch. Collapse or reopen the markup toolbar from its bottom handle.']],
  ['0.1.61', ['Switch between Global and This website above the four modes. Switching back removes the site override.',
    'Distinct webpage drawing cursors, laser recovery and fixes for dynamic website styles.']],
  ['0.1.60', ['Choose a reading mode for each website independently of the global mode.',
    'Webpage warmth and grain now reach 150%. Laser trails are smoother on webpages and PDFs.']],
  ['0.1.59', ['Internal PDF viewer maintenance. Reading controls and saved settings are unchanged.']],
  ['0.1.58', [
    'Web text boxes respond to Save and Cancel. New edits stay marked as unsaved during export.',
    'Web exports stop if the page is replaced. PDF downloads use a cleaned filename.',
    'Updates check that the PDF viewer is included before writing files.',
  ]],
  ['0.1.57', ['Webpage and PDF popups now use 15px text and a wider layout for easier reading.']],
  ['0.1.56', [
    'Webpage controls recover when sites remove the markup layer. Restored pages refresh their reading mode.',
    'The On switch now has a dark background so the label is easier to read.',
  ]],
  ['0.1.55', ['Text selection now defaults to red on webpages and PDFs. Your saved color choice stays the same.']],
  ['0.1.54', ['PDF selections keep the original lettering. Paper tint starts earlier when opening webpages.']],
  ['0.1.53', ['New visual guide with real webpage and PDF controls. Reopen it from Settings → Getting started.']],
  ['0.1.52', [
    'Fixed webpage annotation exports and stopped webpage themes from leaking into PDF tabs.',
    'Reopening a zoomed PDF restores your reading position within the page.',
    'Added a visible message if presentation mode cannot enter fullscreen.',
    'The webpage annotation toolbar labels the text tool Add a text box.',
  ]],
  ['0.1.51', ['After an update, What’s New shows the changes since your previous version. Reopen it from Settings anytime.']],
  ['0.1.50', [
    'Choose Black, Red, or Chrome default for selected text on webpages and PDFs.',
    'Opt in to weekly GitHub checks in Settings. An update badge and notification appear when a newer version is found.',
  ]],
  ['0.1.49', ['Choose PDF reading modes and adjust Paper settings from the extension popup. The popup adapts to PDFs and webpages.']],
  ['0.1.48', [
    'Apply a reading mode across websites with the On/Off switch. Click a site’s name to exclude it.',
    'Webpage markup opens again. The PDF eraser has three sizes, and text highlights merge overlapping boxes.',
  ]],
  ['0.1.47', [
    'Zoomed single-page view scrolls within the page before turning. Continuous scrolling is in the presentation toolbar.',
    'My Marks groups annotations by page. The pen opens in black, the text highlighter shows a text cursor, and the PDF comment tool was removed.',
  ]],
  ['0.1.46', ['Choose Clean, Warm, or Aged Paper presets. Find annotations in My Marks and save pages in My Bookmarks.']],
  ['0.1.45', ['Take a six-step guided tour. The illustrated README covers installation and updates.']],
];

const version = chrome.runtime.getManifest().version;
const previous = new URLSearchParams(location.search).get('from');
const container = document.querySelector('#release-notes');
document.querySelector('#release-version').textContent = `Version ${version}`;
const since = /^\d+\.\d+\.\d+$/.test(previous ?? '') ? previous : null;
for (const [number, changes] of releases) {
  if (compareVersions(number, version) > 0 || (since && compareVersions(number, since) <= 0)) continue;
  const section = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = `Version ${number}`;
  const list = document.createElement('ul');
  for (const change of changes) {
    const item = document.createElement('li');
    item.textContent = change;
    list.append(item);
  }
  section.append(heading, list);
  container.append(section);
}
if (!container.childElementCount) container.textContent = 'No release notes are available for this version yet.';
