import { openModule } from './wasm.js';

export async function openDocuments(source = new URL('./wasm/documents.wasm', import.meta.url)) {
  const run = await openModule(source);
  /** Calls a function that writes a file. When the room is too small it says how much it needs, so ask again. */
  const grow = (size, prepare) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const made = run((wasm, heap) => {
        const [write, ...parts] = prepare(wasm, heap), out = heap.room(Uint8Array, size);
        const length = write(...parts.flatMap(part => part.slice), ...out.slice);
        return length < 0 ? null : length > size ? length : out.read(length);
      });
      if (typeof made !== 'number') return made;
      size = made;
    }
    return null;
  };

  return {
    /** Number of pages, or -1 when the file cannot be read. */
    pages: bytes => run((wasm, heap) => wasm.documents_pages(...heap.put(bytes).slice)),

    /** A payment schedule. `flat` has 6 numbers a month; schedule.blood says what `lines` holds. */
    schedule(flat, lines) {
      const rows = Float64Array.from(flat), words = new TextEncoder().encode(lines.join('\n'));
      return grow(rows.length * 64 + 65536, (wasm, heap) => [wasm.documents_schedule, heap.put(rows), heap.put(words)]);
    },

    /**
     * A contract written in Markdown. `fonts` are the bytes of the regular, bold and italic font.
     * Returns the PDF, or with `preview` what is on each page.
     */
    contract({ text, caption, size, numbered }, fonts, preview = false) {
      const words = new TextEncoder().encode(text), under = new TextEncoder().encode(caption), files = new Uint8Array(fonts.reduce((sum, f) => sum + f.length, 0));
      fonts.reduce((at, font) => { files.set(font, at); return at + font.length; }, 0);
      const made = grow(words.length * 16 + 262144, (wasm, heap) => [(...parts) => wasm.documents_contract(...parts.slice(0, 8), size, +numbered, +preview, ...parts.slice(8)),
        heap.put(words), heap.put(under), heap.put(files), heap.put(Uint32Array.from(fonts, f => f.length))]);
      if (!made || !preview) return made;
      const [first, ...rest] = new TextDecoder().decode(made).split('\n'), [pages, missing] = first.split('\t');
      return { missing, pages: Array.from({ length: Number(pages) }, (_, page) => rest.map(line => line.split('\t')).filter(part => Number(part[0]) === page)
        .map(([, x, y, high, face, wide, words]) => ({ x: Number(x), y: Number(y), size: Number(high), face: Number(face), wide: Number(wide), text: words }))) };
    },

    /** `files` is [{ bytes, pick }]; `pick` is like "1-3,7", and empty means every page. */
    join(files) {
      const total = files.reduce((sum, file) => sum + file.bytes.length, 0);
      const data = new Uint8Array(total);
      let at = 0;
      for (const { bytes } of files) { data.set(bytes, at); at += bytes.length; }
      const lengths = Uint32Array.from(files, file => file.bytes.length);
      const picks = new TextEncoder().encode(files.map(file => file.pick.replace(/\s+/g, '')).join('\n'));
      // Unpacking compressed parts can make the result bigger than the files.
      return grow(total * 2 + 65536, (wasm, heap) => [wasm.documents_join, heap.put(data), heap.put(lengths), heap.put(picks)]);
    },
  };
}
