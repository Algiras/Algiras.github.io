/** Opens a Blood module. `run` gives a function the exports and a heap, and frees what it used. */
export async function openModule(source) {
  const bytes = source instanceof Uint8Array ? source : await fetchBytes(source);
  const module = await WebAssembly.compile(bytes);
  let exports = null;

  return function run(work) {
    if (!exports) {
      exports = new WebAssembly.Instance(module, {}).exports;
      exports.__wasm_call_ctors?.();
    }
    const heap = new Heap(exports);
    try {
      const result = work(exports, heap);
      heap.release();
      return result;
    } catch (error) {
      // After a trap the memory cannot be trusted, so the next call starts fresh.
      exports = null;
      throw error;
    }
  };
}

async function fetchBytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

class Heap {
  #exports;
  #blocks = [];
  constructor(exports) { this.#exports = exports; }

  /** Room for `length` items. Spread `.slice` into a call, and use `.read()` afterwards. */
  room(Type, length) {
    const bytes = Math.max(length, 1) * Type.BYTES_PER_ELEMENT;
    const pointer = this.#exports.blood_alloc(bytes, 16) >>> 0;
    if (!pointer) throw new Error('Not enough memory');
    this.#blocks.push(pointer);
    // Memory can move when it grows, so look at it only when reading or writing.
    const view = count => new Type(this.#exports.memory.buffer, pointer, count);
    return { slice: [pointer, length], view, read: (count = length) => view(count).slice() };
  }

  put(array) {
    const room = this.room(array.constructor, array.length);
    room.view(array.length).set(array);
    return room;
  }

  release() {
    for (const pointer of this.#blocks) this.#exports.blood_free(pointer);
  }
}
