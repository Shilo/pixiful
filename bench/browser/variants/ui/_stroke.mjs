// Shared body of the pointer-drag variants (pencil stroke, picker drag).
// One iteration = one drag: pointerdown, `moves` pointermoves (each measured,
// one animation frame per move, as a real pointer delivers about one move per
// frame), pointerup. Samples are per move; down and up go to metrics.
import { docToClient, measureEvent, pointer, runEvents, settle } from "./_editor.mjs";

export async function drag(s, strokes, { moves = 120, path, frames = 1 }) {
  const samples = [];
  const metrics = { events: 0, frameMs: [], writes: [], frameWrites: [], downMs: [], upMs: [], downWrites: [], upWrites: [] };
  s.profiler?.reset();
  for (let k = 0; k < strokes; k++) {
    s.beforeStroke?.(s, k);
    await settle(2); // untimed: let the previous stroke's end and any color change settle

    const pts = Array.from({ length: moves + 1 }, (_, i) => {
      const [x, y] = path(i, k);
      return docToClient(s.el, x, y);
    });
    const opts = { counter: s.counter, frames, profiler: s.profiler };
    const down = await measureEvent(() => pointer(s.canvas, "pointerdown", pts[0].x, pts[0].y), opts);
    const r = await runEvents(moves, (i) => pointer(s.canvas, "pointermove", pts[i + 1].x, pts[i + 1].y), opts);
    const up = await measureEvent(() => pointer(s.canvas, "pointerup", pts[moves].x, pts[moves].y), opts);
    s.checkStroke?.(s, k);
    samples.push(...r.samples);
    metrics.events += moves;
    metrics.frameMs.push(...r.metrics.frameMs);
    metrics.writes.push(...r.metrics.writes);
    metrics.frameWrites.push(...r.metrics.frameWrites);
    metrics.downMs.push(down.scriptMs);
    metrics.upMs.push(up.scriptMs);
    metrics.downWrites.push(down.writes + down.frameWrites);
    metrics.upWrites.push(up.writes + up.frameWrites);
  }
  if (s.profiler) metrics.profile = s.profiler.snapshot();
  metrics.nullMs = s.nullMs;
  return { samples, metrics };
}
