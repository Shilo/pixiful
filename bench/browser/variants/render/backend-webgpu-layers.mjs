// WebGPU GPU-compositing prototype (render-pass compositing). The layer stack
// is one rgba8uint 2D array texture; the fragment shader composites it with
// Aseprite's integer blendNormal (WGSL i32 division truncates toward zero, as
// the C++ and JS versions do) and paints it over the checker. Shares the
// page-wide device with the display backend.
import { makeVectorLayer, packUniforms, stageCanvas } from "./common.mjs";
import { sharedDevice } from "./backend-webgpu.mjs";

const WGSL = /* wgsl */ `
struct U { v: array<vec4f, 10>, cfg: vec4u, op: array<vec4u, 2> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var layers: texture_2d_array<u32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn m8(a: u32, b: u32) -> u32 { let t = a * b + 128u; return ((t >> 8u) + t) >> 8u; }
fn bn(B: vec4u, S: vec4u, p: u32) -> vec4u {
  if (B.a == 0u) { return vec4u(S.rgb, m8(S.a, p)); }
  if (S.a == 0u) { return B; }
  let Sa = m8(S.a, p); let Ra = Sa + B.a - m8(B.a, Sa);
  let b = vec3i(B.rgb);
  return vec4u(vec3u(b + (vec3i(S.rgb) - b) * i32(Sa) / i32(Ra)), Ra);
}
fn erf1(x: f32) -> f32 { let a = 0.147; let x2 = x * x; return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + a * x2) / (1.0 + a * x2))); }
fn box(x: f32, a: f32, b: f32, s: f32) -> f32 { let k = 0.70710678 / s; return 0.5 * (erf1((b - x) * k) - erf1((a - x) * k)); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let pan = u.v[0].zw; let D = u.v[1].xy; let z = u.v[1].z; let cell = u.v[1].w;
  let c = pos.xy; let rel = c - pan; let d = floor(rel / z);
  var col = u.v[4].rgb;
  if (all(d >= vec2f(0.0)) && all(d < D)) {
    let t = vec2i(d);
    var m = vec4u(0u);
    for (var i = 0u; i < u.cfg.x; i++) {
      let s = textureLoad(layers, t, i, 0);
      if (any(s != vec4u(0u))) { m = bn(m, s, u.op[i >> 2u][i & 3u]); }
    }
    if (u.cfg.z == 1u) { return vec4f(vec3f(m.rgb) / 255.0, 1.0); }
    if (u.cfg.z == 2u) { return vec4f(vec3f(f32(m.a) / 255.0), 1.0); }
    let k = floor(d / cell);
    col = select(u.v[6].rgb, u.v[5].rgb, (k.x + k.y) % 2.0 < 0.5);
    let a = vec4f(m) / 255.0; col = mix(col, a.rgb, a.a);
    if (u.v[2].x > 0.0) {
      let q = rel - 0.5; let g = ceil(q / z);
      if (g.x * z < q.x + 1.0 && g.x >= 1.0 && g.x < D.x) { col = mix(col, u.v[7].rgb, u.v[7].a); }
      if (g.y * z < q.y + 1.0 && g.y >= 1.0 && g.y < D.y) { col = mix(col, u.v[7].rgb, u.v[7].a); }
    }
  } else {
    let lo = pan; let hi = pan + D * z; let s = u.v[2].w; let e = u.v[2].z;
    col = mix(col, u.v[9].rgb, u.v[9].a * box(c.x, lo.x, hi.x, s) * box(c.y, lo.y + u.v[3].x, hi.y + u.v[3].x, s));
    if (all(c >= lo - e) && all(c < hi + e)) { col = mix(col, u.v[8].rgb, u.v[8].a); }
  }
  return vec4f(col, 1.0);
}`;

const pipelines = new WeakMap();

/** @param {HTMLElement} stage @param {{ width: number, height: number, readable?: boolean, marks?: Record<string, number> }} opts */
export async function create(stage, { width, height, readable = false, marks }) {
  const device = await sharedDevice();
  if (marks) marks.device = performance.now();
  const canvas = stageCanvas(stage, width, height, 0);
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.pointerEvents = "none";
  const context = canvas.getContext("webgpu");
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "opaque", colorSpace: "srgb", usage: GPUTextureUsage.RENDER_ATTACHMENT | (readable ? GPUTextureUsage.COPY_SRC : 0) });
  if (marks) marks.context = performance.now();
  let pp = pipelines.get(device);
  if (!pp) {
    const module = device.createShaderModule({ code: WGSL });
    pp = device.createRenderPipelineAsync({ layout: "auto", vertex: { module, entryPoint: "vs" }, fragment: { module, entryPoint: "fs", targets: [{ format }] } });
    pipelines.set(device, pp);
  }
  const pipeline = await pp;
  if (marks) marks.program = performance.now();
  const vector = makeVectorLayer(stage, width, height);
  const data = new ArrayBuffer(208);
  const f32 = new Float32Array(data, 0, 40);
  const u32 = new Uint32Array(data, 160, 12);
  const ubo = device.createBuffer({ size: 208, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let tex = null;
  let bindGroup = null;
  let docW = 0;
  let docH = 0;
  let lost = false;
  device.lost.then(() => {
    lost = true;
  });

  return {
    kind: "webgpu-layers",
    split: true,
    layered: true,
    canvas,
    device,
    context,
    format,
    vector,
    get lost() {
      return lost;
    },
    set mode(m) {
      if (m !== 0) throw new Error("webgpu-layers implements integer mode only");
    },
    set debugOutput(o) {
      u32[2] = o;
    },
    resize(w, h) {
      canvas.width = vector.canvas.width = w;
      canvas.height = vector.canvas.height = h;
    },
    setLayers(n, w, h, opacities) {
      tex?.destroy();
      tex = device.createTexture({ size: [w, h, n], format: "rgba8uint", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      docW = w;
      docH = h;
      u32[0] = n;
      opacities.forEach((o, i) => (u32[4 + i] = Math.round(o * 255)));
      bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: ubo } },
          { binding: 1, resource: tex.createView({ dimension: "2d-array" }) },
        ],
      });
    },
    uploadLayer(i, src, rect) {
      const r = rect ?? { x: 0, y: 0, w: docW, h: docH };
      device.queue.writeTexture({ texture: tex, origin: [r.x, r.y, i] }, src, { offset: (r.y * docW + r.x) * 4, bytesPerRow: docW * 4 }, [r.w, r.h, 1]);
    },
    /** @param {import("./common.mjs").FramePlan} p */
    drawPixels(p) {
      if (lost) return;
      packUniforms(p, f32);
      device.queue.writeBuffer(ubo, 0, data);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }] });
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
      tex?.destroy();
      ubo.destroy();
      canvas.remove();
      vector.canvas.remove();
    },
  };
}
