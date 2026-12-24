// SPDX-License-Identifier: MIT
// Author: JoyRC
export function formatPageDimensions(pageSize) {
  if (!pageSize) return null;
  return `${(pageSize.width / 72).toFixed(2)} \u00d7 ${(pageSize.height / 72).toFixed(2)} in` +
    (pageSize.width >= pageSize.height ? ' (landscape)' : ' (portrait)');
}

export function initProperties(getDocumentState) {
  const propertiesDialog = document.querySelector('#document-properties');
  document.querySelector('#show-document-properties').addEventListener('click', async () => {
    const {documentInfo, engine, currentPage, rotation, originalBytes, fileName} = getDocumentState();
    if (!documentInfo || propertiesDialog.open) return;
    document.querySelector('#viewer-options').hidePopover();
    const info = documentInfo;
    const [pageSize, signatures] = await Promise.all([
      engine.getPageSize(currentPage, 1, rotation).catch(() => null),
      engine.getSignatureSummary().catch(() => null),
    ]);
    const size = originalBytes.byteLength;
    const formattedSize = size >= 1e6 ? `${(size / 1e6).toFixed(1)} MB` : `${(size / 1e3).toFixed(1)} KB`;
    const dimensions = formatPageDimensions(pageSize);
    const groups = [
      [['File name', fileName], ['File size', formattedSize]],
      [['Title', info.Title], ['Author', info.Author], ['Subject', info.Subject], ['Keywords', info.Keywords],
        ['Created', info.created?.toLocaleString()], ['Modified', info.modified?.toLocaleString()],
        ['Application', info.Creator]],
      [['PDF producer', info.Producer], ['PDF version', info.PDFFormatVersion],
        ['Page count', info.pageCount], ['Page size', dimensions],
        ['Fast web view', yesNo(info.IsLinearized)], ['Interactive forms', yesNo(info.IsAcroFormPresent)],
        ['XFA forms', yesNo(info.IsXFAPresent)], ['PDF/A claim', info.claimedPdfA ?
          info.claimedPdfA + ' (declared, not validated)' : 'None declared']],
      [['Digital signatures', signatures === null ? 'Unavailable' : signatures.length || 'None detected'],
        ['Integrity', 'Signature authenticity and tampering are not verified. Metadata dates are editable.']],
      ...(signatures ?? []).map((signature, index) => [
        [`Signature ${index + 1}`, signature.signerName || signature.fieldName],
        ['Signing date', signature.signed?.toLocaleString()], ['Signature format', signature.subFilter],
        ['Signed range', signature.coversWholeDocument ? 'Covers this file' : 'Does not cover this entire file'],
        ['Later PDF revisions', String(signature.modificationsAfterSignature ?? 'Unknown')],
      ]),
    ];
    const details = propertiesDialog.querySelector('dl');
    details.replaceChildren();
    const raw = propertiesDialog.querySelector('#raw-metadata');
    raw.open = false;
    raw.querySelector('pre').textContent = info.rawMetadata || 'No XMP metadata is embedded in this PDF.';
    for (const fields of groups) {
      const group = document.createElement('div');
      for (const [label, value] of fields) {
        const term = document.createElement('dt');
        const description = document.createElement('dd');
        term.textContent = label;
        description.textContent = value || '\u2014';
        group.append(term, description);
      }
      details.append(group);
    }
    if (!propertiesDialog.open) propertiesDialog.showModal();
  });

  function yesNo(value) {
    return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : null;
  }
}
