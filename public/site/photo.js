const A4 = { short: 595.28, long: 841.89 }, MARGIN = 20, MAX_SIDE = 2480;

/** Puts a JPEG on one A4 page, turned to match the picture. */
export function jpegToPdf(jpeg, width, height) {
  const [pageW, pageH] = width > height ? [A4.long, A4.short] : [A4.short, A4.long];
  const scale = Math.min((pageW - MARGIN * 2) / width, (pageH - MARGIN * 2) / height);
  const w = width * scale, h = height * scale;
  const draw = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((pageW - w) / 2).toFixed(2)} ${((pageH - h) / 2).toFixed(2)} cm /Im0 Do Q`;
  const parts = [], offsets = [], encoder = new TextEncoder();
  let length = 0;
  const push = part => { const bytes = typeof part === 'string' ? encoder.encode(part) : part; parts.push(bytes); length += bytes.length; };
  const object = (...body) => { offsets.push(length); push(`${offsets.length} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };

  push('%PDF-1.4\n');
  object('<</Type/Catalog/Pages 2 0 R>>');
  object('<</Type/Pages/Count 1/Kids[3 0 R]>>');
  object(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pageW} ${pageH}]/Resources<</XObject<</Im0 4 0 R>>>>/Contents 5 0 R>>`);
  object(`<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>\nstream\n`, jpeg, '\nendstream');
  object(`<</Length ${draw.length}>>\nstream\n${draw}\nendstream`);
  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n${offsets.map(at => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/** Turns a photo into a PDF. Redrawing it also applies its rotation and drops hidden data such as the location. */
export async function imageToPdf(file) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.88));
  if (!blob) throw new Error('The picture could not be converted');
  return jpegToPdf(new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height);
}
