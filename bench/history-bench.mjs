import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const sizes = [256, 1024];
const layerCount = 4;
const strokeCount = 500;
const strategies = ['document snapshot', 'cel snapshot', 'dirty rectangle'];
const scriptPath = fileURLToPath(import.meta.url);

function makeStrokes(size, count) {
  let seed = 0x7f4a7c15;
  function random(limit) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  }

  return Array.from({ length: count }, (_, index) => {
    const width = 4 + random(29);
    const height = 4 + random(29);
    return {
      layer: index % layerCount,
      x: random(size - width + 1),
      y: random(size - height + 1),
      width,
      height,
      color: 0xff000000 + index + 1,
    };
  });
}

function paint(cel, size, { x, y, width, height, color }) {
  for (let row = 0; row < height; row++) {
    const start = (y + row) * size + x;
    cel.fill(color, start, start + width);
  }
}

function copyRect(cel, size, { x, y, width, height }) {
  const patch = new Uint32Array(width * height);
  for (let row = 0; row < height; row++) {
    const start = (y + row) * size + x;
    patch.set(cel.subarray(start, start + width), row * width);
  }
  return patch;
}

function applyRect(cel, size, { x, y, width, height }, patch) {
  for (let row = 0; row < height; row++) {
    const start = row * width;
    cel.set(patch.subarray(start, start + width), (y + row) * size + x);
  }
}

function makeDocument(size) {
  return Array.from({ length: layerCount }, () => new Uint32Array(size * size));
}

function record(strategy, size, strokes) {
  const document = makeDocument(size);
  const entries = [];
  const start = performance.now();

  for (const stroke of strokes) {
    const { layer } = stroke;
    const cel = document[layer];
    switch (strategy) {
      case 'document snapshot': {
        entries.push({ snapshot: document.map(pixels => pixels.slice()) });
        paint(cel, size, stroke);
        break;
      }
      case 'cel snapshot': {
        entries.push({ layer, snapshot: cel.slice() });
        paint(cel, size, stroke);
        break;
      }
      case 'dirty rectangle': {
        const before = copyRect(cel, size, stroke);
        paint(cel, size, stroke);
        entries.push({ stroke, before, after: copyRect(cel, size, stroke) });
        break;
      }
    }
  }

  return { document, entries, elapsedMs: performance.now() - start };
}

function retainedBytes(entries) {
  return entries.reduce((bytes, entry) => {
    if (Array.isArray(entry.snapshot)) {
      return bytes + entry.snapshot.reduce((sum, pixels) => sum + pixels.byteLength, 0);
    }
    if (entry.snapshot) return bytes + entry.snapshot.byteLength;
    return bytes + entry.before.byteLength + entry.after.byteLength;
  }, 0);
}

function restore(document, size, entry, direction) {
  // A snapshot swaps with the live state so one copy supports both directions.
  if (Array.isArray(entry.snapshot)) {
    for (let layer = 0; layer < layerCount; layer++) {
      [document[layer], entry.snapshot[layer]] = [entry.snapshot[layer], document[layer]];
    }
  } else if (entry.snapshot) {
    [document[entry.layer], entry.snapshot] = [entry.snapshot, document[entry.layer]];
  } else {
    applyRect(document[entry.stroke.layer], size, entry.stroke, entry[direction]);
  }
}

function run(strategy, size) {
  const strokes = makeStrokes(size, strokeCount);
  record(strategy, size, strokes.slice(0, 12));
  globalThis.gc();
  const { document, entries, elapsedMs } = record(strategy, size, strokes);
  assert.equal(entries.length, strokeCount);
  const bytes = retainedBytes(entries);

  const expected = makeDocument(size);
  for (const stroke of strokes) paint(expected[stroke.layer], size, stroke);
  assert.deepEqual(document, expected);
  for (let i = entries.length - 1; i >= 0; i--) restore(document, size, entries[i], 'before');
  assert.deepEqual(document, makeDocument(size));
  for (const entry of entries) restore(document, size, entry, 'after');
  assert.deepEqual(document, expected);

  return { document: `${size}x${size}`, strategy, retainedBytes: bytes, recordMs: +elapsedMs.toFixed(2) };
}

const [mode, size, strategy] = process.argv.slice(2);
if (mode === '--trial') {
  console.log(JSON.stringify(run(strategy, Number(size))));
} else {
  // Isolate trials. The largest deliberately uncapped case retains about 8 GiB.
  for (const documentSize of sizes) {
    const results = strategies.map(name => {
      const output = execFileSync(process.execPath, ['--expose-gc', scriptPath, '--trial', `${documentSize}`, name]);
      return JSON.parse(output.toString());
    });
    console.table(results);
  }
}
