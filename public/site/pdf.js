import { openModule } from './wasm.js';

export async function openDocuments(source = new URL('./wasm/documents.wasm', import.meta.url)) {
  const run = await openModule(source);
  return {
    /** Number of pages, or -1 when the file cannot be read. */
    pages: bytes => run((wasm, heap) => wasm.documents_pages(...heap.put(bytes).slice)),

    /** `files` is [{ bytes, pick }]; `pick` is like "1-3,7", and empty means every page. */
    join(files) {
      const total = files.reduce((sum, file) => sum + file.bytes.length, 0);
      const data = new Uint8Array(total);
      let at = 0;
      for (const { bytes } of files) { data.set(bytes, at); at += bytes.length; }
      const lengths = Uint32Array.from(files, file => file.bytes.length);
      const picks = new TextEncoder().encode(files.map(file => file.pick.replace(/\s+/g, '')).join('\n'));
      // Unpacking compressed parts can make the result bigger than the files, so retry with its size.
      let size = total * 2 + 65536;
      for (let attempt = 0; attempt < 2; attempt++) {
        const made = run((wasm, heap) => {
          const out = heap.room(Uint8Array, size);
          const length = wasm.documents_join(...heap.put(data).slice, ...heap.put(lengths).slice, ...heap.put(picks).slice, ...out.slice);
          return length < 0 ? null : length > size ? length : out.read(length);
        });
        if (typeof made !== 'number') return made;
        size = made;
      }
      return null;
    },
  };
}
