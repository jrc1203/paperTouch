// SPDX-License-Identifier: MIT
// Author: JoyRC
export function drawMarks(context, marks) {
  context.lineJoin = 'round';
  for (const mark of marks) {
    const [[x, y]] = mark.points;
    if (mark.tool === 'note') {
      context.globalAlpha = 1;
      context.font = '13px system-ui, sans-serif';
      const lines = [];
      for (const paragraph of mark.text.split('\n')) {
        let line = '';
        for (const char of paragraph) {
          if (context.measureText(line + char).width > 182) {
            lines.push(line);
            line = '';
          }
          line += char;
        }
        lines.push(line);
        if (lines.length >= 5) break;
      }
      const visible = lines.slice(0, 5);
      const width = Math.max(24, ...visible.map(line => context.measureText(line).width + 14));
      context.fillStyle = '#e8f2ff';
      context.beginPath();
      context.roundRect(x, y, width, visible.length * 16 + 12, 7);
      context.fill();
      context.fillStyle = '#122237';
      visible.forEach((line, index) => context.fillText(line, x + 7, y + 17 + index * 16));
      continue;
    }
    context.globalAlpha = mark.opacity;
    context.lineCap = mark.textLine ? 'butt' : 'round';
    context.strokeStyle = context.fillStyle = mark.color;
    context.lineWidth = mark.width;
    context.beginPath();
    if (mark.points.length === 1) {
      context.arc(x, y, mark.width / 2, 0, 2 * Math.PI);
      context.fill();
      continue;
    }
    context.moveTo(x, y);
    for (let i = 1; i < mark.points.length; i++) context.lineTo(...mark.points[i]);
    context.stroke();
  }
  context.globalAlpha = 1;
}

export function imagePdf(images) {
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let length = 0;
  function append(value) {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    chunks.push(bytes);
    length += bytes.byteLength;
  }
  function object(id, body, binary) {
    offsets[id] = length;
    append(`${id} 0 obj\n${body}`);
    if (binary) {
      append('\nstream\n');
      append(binary);
      append('\nendstream');
    }
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = images.map((_, index) => `${3 + index * 3} 0 R`);
  object(2, `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${images.length} >>`);
  for (const [index, image] of images.entries()) {
    const id = 3 + 3 * index;
    const width = image.cssWidth * .75;
    const height = image.cssHeight * .75;
    const paint = `q ${width} 0 0 ${height} 0 0 cm /Image1 Do Q`;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}]
      /Resources << /XObject << /Image1 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    object(id + 1, `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height}
      /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>`, image.bytes);
    object(id + 2, `<< /Length ${paint.length} >>`, encoder.encode(paint));
  }
  const xref = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, '0')} 00000 n \n`);
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, {type:'application/pdf'});
}
