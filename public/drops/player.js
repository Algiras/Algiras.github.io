const LOOP = 8;
const $ = id => document.getElementById(id);
const canvas = $('screen');
const context = canvas.getContext('2d', { alpha: false });
const { width, height } = canvas;
const count = width * height;

async function load() {
  const response = await fetch('film.wasm');
  if (!response.ok) throw new Error(`film.wasm: HTTP ${response.status}`);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {});
  const film = instance.exports;
  film.__wasm_call_ctors?.();
  const pointer = film.blood_alloc(count * 4, 16) >>> 0;
  if (!pointer) throw new Error('Out of memory');
  return seconds => {
    if (!film.film_render(seconds, width, height, pointer, count)) throw new Error('Frame not drawn');
    // Look the memory up each time: growing it detaches older views.
    const pixels = new Uint8ClampedArray(film.memory.buffer, pointer, count * 4);
    context.putImageData(new ImageData(pixels, width, height), 0, 0);
  };
}

try {
  const draw = await load();
  let now = 0;
  let playing = false;
  let last = 0;
  let times = [];

  const show = () => {
    const start = performance.now();
    draw(now);
    times.push(performance.now() - start);
    $('time').value = now;
    $('clock').textContent = `${now.toFixed(1)} s`;
    if (times.length === 30) {
      const typical = times.sort((a, b) => a - b)[15];
      $('speed').textContent = `${typical.toFixed(1)} ms to draw a frame. 60 frames a second needs under 16.7 ms.`;
      times = [];
    }
  };
  const tick = stamp => {
    if (!playing) return;
    now = (now + (stamp - last) / 1000) % LOOP;
    last = stamp;
    show();
    requestAnimationFrame(tick);
  };
  const setPlaying = on => {
    playing = on;
    $('play').textContent = on ? 'Pause' : 'Play';
    if (on) requestAnimationFrame(stamp => { last = stamp; tick(stamp); });
  };

  $('play').addEventListener('click', () => setPlaying(!playing));
  $('time').addEventListener('input', event => {
    setPlaying(false);
    now = Number(event.target.value);
    show();
  });
  show();
  setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches);
} catch (error) {
  console.error(error);
  $('speed').textContent = 'The film could not start. It needs a browser with WebAssembly SIMD.';
  $('play').disabled = $('time').disabled = true;
}
