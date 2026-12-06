// WebGPU display backend (candidate E). Same shader design as WebGL 2:
// rgba8unorm texture (not -srgb) filled by queue.writeTexture with raw
// straight-alpha bytes, read with textureLoad (no sampler), blended in the
// shader and written to an alphaMode "opaque" canvas, so opaque pixels reach
// the screen byte for byte. One GPUDevice is shared by every instance on the
// page: WebGPU has no per-page context cap, and each canvas only needs its
// own GPUCanvasContext, texture, uniform buffer and bind group.
import { makeVectorLayer, packUniforms, stageCanvas } from "./common.mjs";

const WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: array<vec4f, 10>;
@group(0) @binding(1) var art: texture_2d<f32>;
@group(0) @binding(2) var onion: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn erf1(x: f32) -> f32 { let a = 0.147; let x2 = x * x; return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + a * x2) / (1.0 + a * x2))); }
fn box(x: f32, a: f32, b: f32, s: f32) -> f32 { let k = 0.70710678 / s; return 0.5 * (erf1((b - x) * k) - erf1((a - x) * k)); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let pan = u[0].zw; let D = u[1].xy; let z = u[1].z; let cell = u[1].w;
  let c = pos.xy; let rel = c - pan; let d = floor(rel / z);
  var col = u[4].rgb;
  if (all(d >= vec2f(0.0)) && all(d < D)) {
    let k = floor(d / cell);
    col = select(u[6].rgb, u[5].rgb, (k.x + k.y) % 2.0 < 0.5);
    let t = vec2i(d);
    if (u[2].y > 0.0) { let n = textureLoad(onion, t, 0); col = mix(col, n.rgb, n.a * u[2].y); }
    let a = textureLoad(art, t, 0); col = mix(col, a.rgb, a.a);
    if (u[2].x > 0.0) {
      let q = rel - 0.5; let g = ceil(q / z);
      if (g.x * z < q.x + 1.0 && g.x >= 1.0 && g.x < D.x) { col = mix(col, u[7].rgb, u[7].a); }
      if (g.y * z < q.y + 1.0 && g.y >= 1.0 && g.y < D.y) { col = mix(col, u[7].rgb, u[7].a); }
    }
  } else {
    let lo = pan; let hi = pan + D * z; let s = u[2].w; let e = u[2].z;
    col = mix(col, u[9].rgb, u[9].a * box(c.x, lo.x, hi.x, s) * box(c.y, lo.y + u[3].x, hi.y + u[3].x, s));
    if (all(c >= lo - e) && all(c < hi + e)) { col = mix(col, u[8].rgb, u[8].a); }
  }
  return vec4f(col, 1.0);
}`;

/** @type {Promise<GPUDevice> | null} */
let devicePromise = null;
/** @type {WeakMap<GPUDevice, Promise<GPURenderPipeline>>} */
const pipelines = new WeakMap();

/** The page-wide device. A lost device is dropped so the next create() starts over. */
export function sharedDevice() {
  return (devicePromise ??= (async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw new Error("WebGPU is not available (no adapter).");
    const device = await adapter.requestDevice();
    device.lost.then(() => {
      devicePromise = null;
    });
    return device;
  })().catch((e) => {
    devicePromise = null;
    throw e;
  }));
}

function pipelineFor(device, format) {
  let p = pipelines.get(device);
  if (!p) {
    const module = device.createShaderModule({ code: WGSL });
    p = device.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format }] },
      primitive: { topology: "triangle-list" },
    });
    pipelines.set(device, p);
  }
  return p;
}

/** @param {HTMLElement} stage @param {{ width: number, height: number, readable?: boolean, marks?: Record<string, number> }} opts */
export async function create(stage, { width, height, readable = false, marks }) {
  const device = await sharedDevice();
  if (marks) marks.device = performance.now();
  const canvas = stageCanvas(stage, width, height, 0);
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.pointerEvents = "none";
  const context = /** @type {GPUCanvasContext | null} */ (canvas.getContext("webgpu"));
  if (!context) {
    canvas.remove();
    throw new Error("WebGPU canvas context is not available.");
  }
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({
    device,
    format,
    alphaMode: "opaque",
    colorSpace: "srgb",
    // COPY_SRC only for the correctness readback.
    usage: GPUTextureUsage.RENDER_ATTACHMENT | (readable ? GPUTextureUsage.COPY_SRC : 0),
  });
  if (marks) marks.context = performance.now();
  const pipeline = await pipelineFor(device, format);
  if (marks) marks.program = performance.now();
  const vector = makeVectorLayer(stage, width, height);
  const uniforms = new Float32Array(40);
  const ubo = device.createBuffer({ size: uniforms.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const texture = (w, h) => device.createTexture({ size: [w, h], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  const empty = texture(1, 1);
  let art = null;
  let onion = null;
  let bindGroup = null;
  let lost = false;
  device.lost.then(() => {
    lost = true;
  });

  const bind = () => {
    bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: ubo } },
        { binding: 1, resource: (art ?? empty).createView() },
        { binding: 2, resource: (onion ?? empty).createView() },
      ],
    });
  };
  bind();

  return {
    kind: "webgpu",
    split: true,
    canvas,
    device,
    context,
    format,
    vector,
    get lost() {
      return lost;
    },
    resize(w, h) {
      // A resized WebGPU canvas keeps its configuration; the next getCurrentTexture() has the new size.
      canvas.width = vector.canvas.width = w;
      canvas.height = vector.canvas.height = h;
    },
    upload(bytes, w, h, rect) {
      if (!art || art.width !== w || art.height !== h) {
        art?.destroy();
        art = texture(w, h);
        bind();
        rect = null;
      }
      const r = rect ?? { x: 0, y: 0, w, h };
      // writeTexture reads the rect out of the full-width buffer (no 256-byte row alignment rule).
      device.queue.writeTexture({ texture: art, origin: [r.x, r.y] }, bytes, { offset: (r.y * w + r.x) * 4, bytesPerRow: w * 4 }, [r.w, r.h]);
    },
    setOnion(bytes, w, h) {
      onion?.destroy();
      onion = null;
      if (bytes) {
        onion = texture(w, h);
        device.queue.writeTexture({ texture: onion }, bytes, { bytesPerRow: w * 4 }, [w, h]);
      }
      bind();
    },
    /** @param {import("./common.mjs").FramePlan} p */
    drawPixels(p) {
      if (lost) return;
      packUniforms(p, uniforms);
      if (!onion) uniforms[9] = 0;
      device.queue.writeBuffer(ubo, 0, uniforms);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    beginVector() {
      vector.setTransform(1, 0, 0, 1, 0, 0);
      vector.clearRect(0, 0, vector.canvas.width, vector.canvas.height);
    },
    destroy() {
      context.unconfigure();
      art?.destroy();
      onion?.destroy();
      empty.destroy();
      ubo.destroy();
      canvas.remove();
      vector.canvas.remove();
    },
  };
}
