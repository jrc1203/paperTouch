// SPDX-License-Identifier: MIT
// Author: JoyRC
// Export the current marks as a portable, page-grouped Markdown note.
export function researchMarkdown(fileName, marks) {
  const title = (fileName || 'PDF notes').replace(/[\r\n]+/g, ' ');
  const lines = ['# ' + title, ''];
  const pages = new Map();
  const groups = new Set();
  for (const mark of [...marks].sort((a, b) => a.page - b.page)) {
    const group = mark.group && mark.page + ':' + mark.group;
    if (group && groups.has(group)) continue;
    if (group) groups.add(group);
    if (!pages.has(mark.page)) pages.set(mark.page, []);
    const label = mark.text?.trim().replace(/\s+/g, ' ') ||
      (mark.kind === 'highlight' || mark.freeHighlight ? 'Highlight' : 'Pen mark');
    pages.get(mark.page).push(label);
  }
  for (const [page, items] of pages) {
    lines.push('## Page ' + page, '', ...items.map(item => '- ' + item.replace(/[\r\n]+/g, ' ')), '');
  }
  if (!pages.size) lines.push('No marks in this document yet.');
  return lines.join('\n');
}

export function initResearchNotes({getMarks, getState}) {
  document.querySelector('#export-research-notes').addEventListener('click', () => {
    const {downloadName, fileName} = getState();
    const blob = new Blob([researchMarkdown(fileName, getMarks())], {type:'text/markdown;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = (downloadName || 'document.pdf').replace(/\.pdf$/i, '') + ' - notes.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });
}
