// SPDX-License-Identifier: MIT
// Author: JoyRC
export function displayPage(page, labels) {
  return labels?.[page - 1] || String(page);
}

export function resolvePage(value, labels, count) {
  const input = String(value).trim();
  if (input.startsWith('#')) return physicalPage(input.slice(1), count);
  if (labels) {
    const index = labels.indexOf(input);
    if (index >= 0) return index + 1;
  }
  return physicalPage(input, count);
}

function physicalPage(input, count) {
  if (!/^\d+$/.test(input)) return null;
  const number = Number(input);
  return Number.isInteger(number) && number >= 1 && number <= count ? number : null;
}
