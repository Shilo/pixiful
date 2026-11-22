import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const width = 1024;
const height = 1024;
const replacement = 2;
const trials = 25;
const warmups = 8;

class WorkStack {
  values = new Uint32Array(64);
  length = 0;
  peak = 0;

  reset() {
    this.length = 0;
    this.peak = 0;
  }

  push(value) {
    if (this.length === this.values.length) {
      const grown = new Uint32Array(this.values.length * 2);
      grown.set(this.values);
      this.values = grown;
    }
    this.values[this.length++] = value;
    if (this.length > this.peak) this.peak = this.length;
  }

  pop() {
    return this.values[--this.length];
  }
}

function stackFill(pixels, width, start, replacement, stack) {
  const original = pixels[start];
  if (original === replacement) return;

  function visit(index) {
    if (pixels[index] !== original) return;
    pixels[index] = replacement;
    stack.push(index);
  }

  visit(start);
  while (stack.length) {
    const index = stack.pop();
    const x = index % width;
    if (x > 0) visit(index - 1);
    if (x < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < pixels.length - width) visit(index + width);
  }
}

function scanlineFill(pixels, width, start, replacement, stack) {
  const original = pixels[start];
  if (original === replacement) return;

  function visitRun(index, rowStart) {
    let left = index;
    let right = index;
    while (left > rowStart && pixels[left - 1] === original) left--;
    while (right + 1 < rowStart + width && pixels[right + 1] === original) right++;
    pixels.fill(replacement, left, right + 1);
    stack.push(left);
    stack.push(right);
    return right;
  }

  function visitNeighbors(left, right, rowStart) {
    for (let index = left; index <= right; index++) {
      if (pixels[index] === original) index = visitRun(index, rowStart);
    }
  }

  visitRun(start, start - (start % width));
  while (stack.length) {
    const right = stack.pop();
    const left = stack.pop();
    const rowStart = left - (left % width);
    if (rowStart > 0) visitNeighbors(left - width, right - width, rowStart - width);
    if (rowStart < pixels.length - width) visitNeighbors(left + width, right + width, rowStart + width);
  }
}

function combFixture() {
  const pixels = new Uint32Array(width * height);
  // The open top row connects all even columns. Odd columns below it are barriers.
  for (let y = 1; y < height; y++) {
    for (let x = 1; x < width; x += 2) pixels[y * width + x] = 1;
  }
  return pixels;
}

function benchmark(fixture, source) {
  const expected = source.map(pixel => pixel === 0 ? replacement : pixel);
  const filledPixels = expected.reduce((count, pixel) => count + Number(pixel === replacement), 0);
  const work = source.slice();
  const strategies = [scanlineFill, stackFill].map(fill => ({ fill, stack: new WorkStack(), timings: [] }));

  for (let trial = 0; trial < warmups + trials; trial++) {
    // Alternate the order to reduce first/second-run bias.
    for (let i = 0; i < strategies.length; i++) {
      const { fill, stack, timings } = strategies[(i + trial) % strategies.length];
      work.set(source);
      stack.reset();
      const start = performance.now();
      fill(work, width, 0, replacement, stack);
      const elapsed = performance.now() - start;
      assert.deepEqual(work, expected);
      if (trial >= warmups) timings.push({ elapsed, peak: stack.peak });
    }
  }

  return strategies.map(({ fill, stack, timings }) => {
    const times = timings.map(sample => sample.elapsed).sort((a, b) => a - b);
    const peakWorklistBytes = Math.max(...timings.map(sample => sample.peak)) * Uint32Array.BYTES_PER_ELEMENT;
    return {
      fixture,
      strategy: fill.name,
      filledPixels,
      medianMs: +times[Math.floor(trials / 2)].toFixed(2),
      p95Ms: +times[Math.ceil(trials * 0.95) - 1].toFixed(2),
      peakWorklistBytes,
      worklistCapacityBytes: stack.values.byteLength,
    };
  });
}

console.table([
  ...benchmark('solid', new Uint32Array(width * height)),
  ...benchmark('comb', combFixture()),
]);
