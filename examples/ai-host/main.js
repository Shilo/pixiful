// A host-run AI provider (auth "host") wired into the editor. In a real app, `run` would call the
// provider with a key your app already holds in the browser, or your own server if you bill users.
// Here it draws a pattern in the page, so the example needs no network, no key and no account.
import { createPixelEditor } from "pixiful";
import { AiError } from "pixiful/ai";

const PATTERNS = ["stripes", "checks", "rings", "dots", "diagonal"];
const FALLBACK_COLORS = ["#1d2b53", "#7e2553", "#008751", "#ffa300", "#29adff", "#ff77a8"];

/** Waits like a remote job would, and stops at once when the editor aborts (Stop, timeout, close). */
function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException("Stopped", "AbortError"));
    };
    if (signal.aborted) return abort();
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Whether pixel (x, y) takes the second color of `kind`. */
function stripe(kind, x, y, w, h, period) {
  switch (kind) {
    case "checks": return (Math.floor(x / period) + Math.floor(y / period)) % 2 === 1;
    case "rings": return Math.floor(Math.hypot(x - w / 2 + 0.5, y - h / 2 + 0.5) / period) % 2 === 1;
    case "dots": return (x % (period * 2)) < period && (y % (period * 2)) < period;
    case "diagonal": return Math.floor((x + y) / period) % 2 === 1;
    default: return Math.floor(y / period) % 2 === 1;
  }
}

/**
 * Paints a pattern as straight RGBA. With a source, the pattern fills only the source's drawn
 * pixels; otherwise it fills a disc when the editor wants a transparent background.
 */
function paint(req, kind, seed) {
  const { width: w, height: h } = req.size;
  const colors = req.palette?.colors.length >= 2 ? req.palette.colors : FALLBACK_COLORS;
  const a = rgb(colors[seed % colors.length]);
  const b = rgb(colors[(seed + 1 + (seed >> 3) % (colors.length - 1)) % colors.length]);
  const period = Math.max(1, Math.round(Math.min(w, h) / 8));
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inside = req.source
        ? req.source.data[i + 3] > 0
        : req.background === "opaque" || Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) < 0.45;
      if (!inside) continue;
      data.set([...(stripe(kind, x, y, w, h, period) ? b : a), 255], i);
    }
  }
  return { width: w, height: h, data };
}

/** The "Invert colors" action: the source's drawn pixels with their colors inverted. */
function invert(source) {
  const data = new Uint8ClampedArray(source.data);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    data[i] = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
  }
  return { width: source.width, height: source.height, data };
}

/**
 * The host's own sign-in, here a checkbox in the header. A real app reads its session or the key it
 * holds; the editor calls `connect` again for every run, so signing out or in takes effect at once.
 */
const session = document.querySelector("#signed-in");

/** The provider definition: plain data plus a lazy `connect`. Nothing here touches the network. */
const patterns = {
  id: "demo-patterns",
  label: "Pattern demo",
  origin: "this page",
  auth: "host",
  costLabel: "Free demo, made in this page",
  async connect() {
    // Signed out: the editor shows these words, with Sign in.
    if (!session.checked) throw new AiError("auth", "Sign in to the demo to make patterns.");
    return {
      models: () => [{
        id: "patterns",
        label: "Patterns",
        description: "Stripes, checks, rings, dots or diagonal lines in your palette.",
        kind: "pixel",
        edit: "source",
        transparency: "native",
        palette: "enforce",
        maxCount: 1,
        limits: { maxWidth: 256, maxHeight: 256 },
        maxPromptLength: 200,
        timeoutMs: 15_000,
        actions: [{
          id: "invert", label: "Invert colors", description: "Inverts the colors of what you drew.",
          input: "image", prompt: "none", output: "image",
        }],
      }],
      async run(req, ctx) {
        // Report progress the way a queued remote job would.
        ctx.progress({ stage: "queued", queuePosition: 1 });
        await wait(300, ctx.signal);
        ctx.progress({ stage: "running", fraction: 0.5 });
        await wait(400, ctx.signal);
        if (req.action === "invert") {
          if (!req.source) throw new AiError("invalid", "Nothing to invert.");
          return { images: [{ image: invert(req.source), fit: "exact" }] };
        }
        // Stands in for a key the provider no longer accepts (signed out since connecting): a real one answers 401.
        if (!session.checked) throw new AiError("auth", "");
        if (/\bfail\b/i.test(req.prompt)) {
          // Shows how a refusal looks: the editor shows its own message for the code, and `detail` under Details.
          throw new AiError("refused", "Refused.", { detail: "The demo refuses prompts that contain the word “fail”." });
        }
        const words = req.prompt.toLowerCase();
        const seed = Math.floor(Math.random() * 1000);
        const kind = PATTERNS.find((p) => words.includes(p.replace(/s$/, ""))) ?? PATTERNS[seed % PATTERNS.length];
        ctx.progress({ stage: "receiving" });
        return {
          images: [{ image: paint(req, kind, seed), fit: "exact", seed }],
          model: "patterns",
          sentPrompt: `${kind} pattern`,
        };
      },
    };
  },
  // The editor's Sign in button. Settles when the host's sign-in closes; the editor then looks again.
  signIn() {
    session.focus();
    return new Promise((done) => session.addEventListener("change", done, { once: true }));
  },
};

const log = document.querySelector("#activity");
function record(event) {
  // onActivity never carries keys or pixels, so the whole event is safe to show.
  const { type, runId, ...rest } = event;
  const li = document.createElement("li");
  li.textContent = `${new Date().toLocaleTimeString()} ${type} ${runId} ${JSON.stringify(rest)}`;
  log.prepend(li);
}

const editor = await createPixelEditor(document.querySelector("#editor"), {
  width: 32,
  height: 32,
  title: "Pattern",
  ai: {
    // A host provider needs no setup, so the Generate tool shows from the start.
    ready: true,
    providers: [patterns],
    // Every kept result lands on its own new layer; the user's drawing is never replaced.
    allow: { commit: ["new-layer"] },
    // This page shows its own notice in the header instead of the editor's first-send dialog.
    notice: false,
    onActivity: record,
  },
});
window.pixifulExample = editor;
document.body.dataset.ready = "true";
