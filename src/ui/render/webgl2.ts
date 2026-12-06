/**
 * WebGL 2 backend, created synchronously at mount (about 10 ms; no Canvas 2D first frame and no
 * visible swap). One full-screen triangle paints the whole pixel layer: bed, analytic artboard
 * shadow, checker, onion, artwork, pixel grid and edge hairline. The vector overlays stay on the
 * top canvas, which becomes transparent above this one.
 *
 * Exactness: the composite is uploaded as straight RGBA8 (not sRGB) with no premultiplication and
 * no color conversion, read with `texelFetch` and written to an opaque (`alpha: false`) drawing
 * buffer, and `mix(base, art, 1.0)` is the art color, so opaque artwork reaches the screen byte for
 * byte. The document pixel under each device pixel comes from a lookup row computed in JS with the
 * hit-testing formula `floor((device + 0.5 - pan) / zoom)`, so the pixel painted is the pixel a
 * click hits at every zoom (Canvas 2D's scaled `drawImage` can pick a neighbour at fractional zoom).
 *
 * Its canvas sits in a closed shadow root of an `aria-hidden`, `pointer-events: none` layer after
 * the top canvas, so `.stage canvas` still names only the input canvas. Results:
 * docs/research/stack-refactor/11-webgl2-backend.md.
 */
import type { Rect } from "../../core/index.js";
import { acquireContext, fitsTexture, genericRenderer, releaseContext, softwareRenderer, type BackendHost, type ContextRegistry, type GpuBackend, type OnionLayer, type Refusal } from "./backend.js";
import { samePixels, type FramePlan } from "./plan.js";

const VS = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0,1);}`;

// u[0] view (W, H, panX, panY)    u[1] doc (docW, docH, zoom, checker cell in doc px)
// u[2] (grid, onion 0 alpha, edge, shadow sigma)    u[3] (shadow offset y, onion 1 alpha, art visible, 0)
// u[4..9] bed, checkA, checkB, grid, edge, shadow (0..1 straight RGBA)
// u[10] (first column, last row + 1) of the target: (0, H) on screen, a sub-rectangle for a readback
const FS = `#version 300 es
precision highp float;precision highp int;
uniform vec4 u[11];uniform highp isampler2D map;uniform sampler2D art,on0,on1;out vec4 o;
float erf1(float x){float a=.147,x2=x*x;return sign(x)*sqrt(1.-exp(-x2*(1.2732395+a*x2)/(1.+a*x2)));}
float box(float x,float a,float b,float s){float k=.70710678/s;return .5*(erf1((b-x)*k)-erf1((a-x)*k));}
void main(){
vec2 pan=u[0].zw,D=u[1].xy;float z=u[1].z;
ivec2 p=ivec2(int(gl_FragCoord.x+u[10].x),int(u[10].y-gl_FragCoord.y));vec2 c=vec2(p)+.5;
ivec2 d=ivec2(texelFetch(map,ivec2(p.x,0),0).r,texelFetch(map,ivec2(p.y,1),0).r);
vec3 col=u[4].rgb*u[4].a;
if(d.x>=0&&d.y>=0){
ivec2 k=d/int(u[1].w);vec4 ch=((k.x+k.y)&1)==0?u[5]:u[6];col=mix(col,ch.rgb,ch.a);
if(u[2].y>0.){vec4 n=texelFetch(on0,d,0);col=mix(col,n.rgb,n.a*u[2].y);}
if(u[3].y>0.){vec4 n=texelFetch(on1,d,0);col=mix(col,n.rgb,n.a*u[3].y);}
vec4 a=texelFetch(art,d,0);col=mix(col,a.rgb,a.a);
if(u[2].x>0.){vec2 q=c-.5-pan,g=ceil(q/z);
if(g.x*z<q.x+1.&&g.x>=1.&&g.x<D.x)col=mix(col,u[7].rgb,u[7].a);
if(g.y*z<q.y+1.&&g.y>=1.&&g.y<D.y)col=mix(col,u[7].rgb,u[7].a);}
}else if(u[3].z>0.){
vec2 lo=pan,hi=pan+D*z;float s=u[2].w,e=u[2].z;
col=mix(col,u[9].rgb,u[9].a*box(c.x,lo.x,hi.x,s)*box(c.y,lo.y+u[3].x,hi.y+u[3].x,s));
if(all(greaterThanEqual(c,lo-e))&&all(lessThan(c,hi+e)))col=mix(col,u[8].rgb,u[8].a);
}
o=vec4(col,1);}`;

/** Thrown when this backend cannot be used here; the façade stays on Canvas 2D. */
export class BackendRefused extends Error {
  constructor(readonly reason: Refusal) {
    super(`WebGL 2 refused: ${reason}`);
  }
}

let colorCtx: CanvasRenderingContext2D | null = null;
const colors = new Map<string, readonly number[]>();
/** Any CSS color as the 0..1 straight sRGB RGBA Canvas 2D paints for it (cached). */
function parseColor(css: string): readonly number[] {
  let rgba = colors.get(css);
  if (rgba) return rgba;
  colorCtx ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
  const ctx = colorCtx;
  ctx.fillStyle = "#000";
  ctx.fillStyle = css;
  const s = String(ctx.fillStyle);
  let v: number[];
  if (s.startsWith("#")) v = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 255];
  else if (/^rgba?\(/.test(s)) {
    const p = s.slice(s.indexOf("(") + 1, -1).split(",").map(parseFloat);
    v = [p[0]!, p[1]!, p[2]!, Math.round((p[3] ?? 1) * 255)];
  } else {
    // Other serializations (wide-gamut colors): what Canvas 2D paints for it.
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    v = [...ctx.getImageData(0, 0, 1, 1).data];
  }
  rgba = v.map((n) => n / 255);
  colors.set(css, rgba);
  return rgba;
}

export interface WebGL2Options {
  /** Refuse software rendering (`failIfMajorPerformanceCaveat`): true for `auto`. */
  refuseCaveat: boolean;
  registry: ContextRegistry;
  /** The document size the backend must be able to show. */
  docWidth: number;
  docHeight: number;
  /** Names the editor across re-created backends, for the registry's back-off (default: this backend). */
  key?: object;
}

export class WebGL2Backend implements GpuBackend {
  readonly kind = "webgl2" as const;
  readonly sharesTopCanvas = false;
  onLost: (() => void) | null = null;
  onRestored: (() => void) | null = null;
  readonly maxTextureSize: number;
  private readonly layer: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly vector: () => CanvasRenderingContext2D;
  private vectorCtx: CanvasRenderingContext2D | null = null;
  private readonly registry: ContextRegistry;
  private readonly uniforms = new Float32Array(44);
  private loc: WebGLUniformLocation | null = null;
  private art: WebGLTexture | null = null;
  private onion: WebGLTexture[] = [];
  private onionAlpha: number[] = [];
  private empty: WebGLTexture | null = null;
  private map: WebGLTexture | null = null;
  /** The plan values the lookup rows were built for (width, height, pan, zoom, document size). */
  private readonly mapKey = new Float64Array(7).fill(NaN);
  /** The lookup rows (reused while the screen size holds) and the texture width they were allocated at. */
  private mapData = new Int32Array(0);
  private mapW = 0;
  /** The largest drawing buffer this context shows: texture and viewport limits per side. */
  private readonly maxScreen: [number, number];
  /** The area of a drawing buffer the browser clamped (browsers clamp by area as well as by side). */
  private maxArea = Infinity;
  private kept = new Map<string, WebGLTexture>();
  private fbo: [WebGLFramebuffer | null, WebGLFramebuffer | null] = [null, null];
  private bytes: Uint8ClampedArray | null = null;
  private docW = 0;
  private docH = 0;
  private lost = false;
  /** The last plan drawn, and whether anything changed since (null plan: draw). */
  private plan: FramePlan | null = null;
  private dirty = true;
  private readonly offs: Array<() => void> = [];

  /** `vector` gets the top canvas's 2D context (taken on first use, so the façade sets its attributes). */
  constructor(host: BackendHost, vector: () => CanvasRenderingContext2D, opts: WebGL2Options) {
    this.vector = vector;
    this.registry = opts.registry;
    if (!acquireContext(this, opts.registry, opts.key ?? this)) throw new BackendRefused("budget");
    const layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:absolute;inset:0;z-index:-1;pointer-events:none";
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    layer.attachShadow({ mode: "closed" }).append(canvas);
    const gl = canvas.getContext("webgl2", {
      alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true,
      preserveDrawingBuffer: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: opts.refuseCaveat,
    });
    if (!gl) {
      releaseContext(this, opts.registry);
      throw new BackendRefused(typeof WebGL2RenderingContext === "undefined" || !opts.refuseCaveat ? "unsupported" : "caveat");
    }
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as ArrayLike<number> | null;
    // The lookup texture is as wide as the longer screen side, so the texture size bounds both.
    this.maxScreen = [Math.min(this.maxTextureSize, viewport?.[0] ?? Infinity), Math.min(this.maxTextureSize, viewport?.[1] ?? Infinity)];
    this.layer = layer;
    this.canvas = canvas;
    this.gl = gl;
    try {
      // Some browsers (headless Chromium on SwiftShader) do not report software rendering as a
      // major performance caveat: refuse it by name for `auto` too.
      const refusal = opts.refuseCaveat && softwareRenderer(this.rendererName())
        ? "caveat"
        : !this.fits(opts.docWidth, opts.docHeight) ? "texture-size" : null;
      if (refusal) throw new BackendRefused(refusal);
      this.init();
    } catch (error) {
      // Free the context and the budget slot before reporting why.
      this.destroy();
      throw error;
    }
    host.canvas.after(layer);
    const listen = (type: string, fn: (e: Event) => void) => {
      canvas.addEventListener(type, fn);
      this.offs.push(() => canvas.removeEventListener(type, fn));
    };
    listen("webglcontextlost", (e) => {
      e.preventDefault(); // without this no webglcontextrestored ever fires
      this.lost = true;
      this.forget();
      this.onLost?.();
    });
    listen("webglcontextrestored", () => {
      this.lost = false;
      this.init();
      this.onRestored?.();
    });
  }

  fits(width: number, height: number): boolean {
    return fitsTexture(this.maxTextureSize, width, height);
  }

  fitsScreen(width: number, height: number): boolean {
    return width <= this.maxScreen[0] && height <= this.maxScreen[1] && width * height <= this.maxArea;
  }

  /** The GPU's name: `RENDERER`, or the unmasked one where `RENDERER` is generic (Chromium). */
  private rendererName(): string {
    const gl = this.gl;
    const name = String(gl.getParameter(gl.RENDERER) ?? "");
    if (!genericRenderer(name)) return name;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "") : name;
  }

  private texture(unit: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** Builds the program and the fixed state (again after a restore). */
  private init(): void {
    const gl = this.gl;
    const prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`WebGL 2 program: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.useProgram(prog);
    this.loc = gl.getUniformLocation(prog, "u");
    ["art", "on0", "on1", "map"].forEach((name, i) => gl.uniform1i(gl.getUniformLocation(prog, name), i));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    this.empty = this.texture(0);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
    this.map = this.texture(3);
    this.fbo = [gl.createFramebuffer(), gl.createFramebuffer()];
    gl.bindVertexArray(gl.createVertexArray());
    this.forget();
  }

  /** Drops every texture reference (the context is gone or rebuilt): the façade re-uploads. */
  private forget(): void {
    this.art = null;
    this.onion = [];
    this.onionAlpha = [];
    this.kept.clear();
    this.mapKey.fill(NaN);
    this.mapW = 0;
    this.docW = this.docH = 0;
    this.plan = null;
    this.dirty = true;
  }

  resize(width: number, height: number): void {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.dirty = true;
    // A browser may give a smaller drawing buffer than asked (memory limits): remember the limit,
    // so `fitsScreen` turns false and the façade shows this screen with Canvas 2D.
    const gl = this.gl;
    if (this.lost || gl.isContextLost()) return;
    const given = gl.drawingBufferWidth * gl.drawingBufferHeight;
    if (given < width * height) this.maxArea = Math.min(this.maxArea, given);
  }

  setVisible(on: boolean): void {
    this.layer.style.display = on ? "" : "none";
    if (!on) this.canvas.width = this.canvas.height = 1;
    this.dirty = true;
  }

  setArt(bytes: Uint8ClampedArray, width: number, height: number): void {
    this.bytes = bytes;
    this.dropFrames();
    this.setOnion(null);
    if (this.lost) return;
    const gl = this.gl;
    if (width !== this.docW || height !== this.docH || !this.art) {
      if (this.art) gl.deleteTexture(this.art);
      this.art = this.texture(0);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
      this.docW = width;
      this.docH = height;
    }
    this.dirty = true;
  }

  uploadArt(rect: Rect | null): void {
    const bytes = this.bytes;
    if (this.lost || !bytes || !this.art) return;
    const gl = this.gl;
    const w = this.docW;
    const r = rect ?? { x: 0, y: 0, w, h: this.docH };
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.art);
    // The dirty rectangle straight out of the full-width buffer: no JS copy.
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, w);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, r.x);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, r.y);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    this.dirty = true;
  }

  setOnion(layers: readonly OnionLayer[] | null): void {
    const gl = this.gl;
    // The editor shows at most two neighbours (previous, next); they blend in order under the art.
    const want = layers && !this.lost ? Math.min(2, layers.length) : 0;
    // Textures are document-sized (setArt drops them on a new size): reuse what is there.
    for (const t of this.onion.splice(want)) gl.deleteTexture(t);
    this.onionAlpha.length = 0;
    this.dirty = true;
    for (let i = 0; i < want; i++) {
      const { bytes, alpha } = layers![i]!;
      let t = this.onion[i];
      if (t) {
        gl.activeTexture(gl.TEXTURE1 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      } else {
        t = this.texture(1 + i);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.docW, this.docH);
        this.onion.push(t);
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.docW, this.docH, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      this.onionAlpha.push(alpha);
    }
  }

  /** Copies one document-sized texture into another on the GPU. */
  private copy(from: WebGLTexture, to: WebGLTexture): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo[0]);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbo[1]);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0);
    gl.blitFramebuffer(0, 0, this.docW, this.docH, 0, 0, this.docW, this.docH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  keepFrame(id: string): boolean {
    if (this.lost || !this.art) return false;
    const gl = this.gl;
    const t = this.texture(4);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.docW, this.docH);
    // Copy on the GPU: no second upload of the frame.
    this.copy(this.art, t);
    const old = this.kept.get(id);
    if (old) gl.deleteTexture(old);
    this.kept.set(id, t);
    return true;
  }

  showFrame(id: string): boolean {
    const t = this.kept.get(id);
    if (!t || this.lost || !this.art) return false;
    // Into the artwork texture, as Canvas 2D copies into its composite: a later dirty-rectangle
    // upload then lands on the frame shown, not on whatever was uploaded before.
    this.copy(t, this.art);
    this.dirty = true;
    return true;
  }

  dropFrames(): void {
    for (const t of this.kept.values()) this.gl.deleteTexture(t);
    this.kept.clear();
  }

  /** The column and row lookup: the document pixel under each device pixel (-1 outside). */
  private updateMap(p: FramePlan): void {
    const k = this.mapKey;
    if (k[0] === p.width && k[1] === p.height && k[2] === p.panX && k[3] === p.panY && k[4] === p.zoom && k[5] === p.docWidth && k[6] === p.docHeight) return;
    k[0] = p.width; k[1] = p.height; k[2] = p.panX; k[3] = p.panY; k[4] = p.zoom; k[5] = p.docWidth; k[6] = p.docHeight;
    const w = Math.max(p.width, p.height);
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    // Pan and zoom only rewrite the rows; storage and texture are reallocated on a new screen size.
    const fresh = w !== this.mapW;
    if (fresh) this.mapData = new Int32Array(w * 2);
    const map = this.mapData;
    map.fill(-1);
    for (let x = 0; x < p.width; x++) {
      const d = Math.floor((x + 0.5 - p.panX) / p.zoom);
      if (d >= 0 && d < p.docWidth) map[x] = d;
    }
    for (let y = 0; y < p.height; y++) {
      const d = Math.floor((y + 0.5 - p.panY) / p.zoom);
      if (d >= 0 && d < p.docHeight) map[w + y] = d;
    }
    if (fresh) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32I, w, 2, 0, gl.RED_INTEGER, gl.INT, map);
      this.mapW = w;
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, 2, gl.RED_INTEGER, gl.INT, map);
  }

  drawPixels(plan: FramePlan): void {
    if (this.lost) return;
    // Overlay-only frames leave the GPU canvas alone: it keeps showing the last frame.
    if (!this.dirty && samePixels(this.plan, plan)) return;
    this.plan = plan;
    this.dirty = false;
    this.render(plan);
  }

  private bind(unit: number, tex: WebGLTexture | null | undefined): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex ?? this.empty);
  }

  /** Draws the plan to the bound framebuffer, whose pixel (0, 0) is screen column `x0`, row `rowEnd - 1`. */
  private render(p: FramePlan, x0 = 0, rowEnd = p.height, width = p.width, height = p.height): void {
    const gl = this.gl;
    this.updateMap(p);
    const u = this.uniforms;
    const dw = p.docWidth * p.zoom;
    const dh = p.docHeight * p.zoom;
    // Some artwork on screen (as `visibleArt`, without its object).
    const visible = Math.min(p.width, p.panX + dw) > Math.max(0, p.panX) && Math.min(p.height, p.panY + dh) > Math.max(0, p.panY);
    u[0] = p.width; u[1] = p.height; u[2] = p.panX; u[3] = p.panY;
    u[4] = p.docWidth; u[5] = p.docHeight; u[6] = p.zoom; u[7] = Math.max(1, Math.round(p.checkerCell / p.zoom));
    u[8] = p.grid ? 1 : 0; u[9] = p.onion ? this.onionAlpha[0] ?? 0 : 0; u[10] = p.edge; u[11] = p.shadowBlur / 2;
    u[12] = p.shadowOffsetY; u[13] = p.onion ? this.onionAlpha[1] ?? 0 : 0; u[14] = visible ? 1 : 0; u[15] = 0;
    const t = p.theme;
    u.set(parseColor(t.bed), 16);
    u.set(parseColor(t.checkA), 20);
    u.set(parseColor(t.checkB), 24);
    u.set(parseColor(t.grid), 28);
    u.set(parseColor(t.edge), 32);
    u.set(parseColor(t.shadow), 36);
    u[40] = x0;
    u[41] = rowEnd;
    gl.viewport(0, 0, width, height);
    gl.uniform4fv(this.loc, u);
    this.bind(0, this.art);
    this.bind(1, this.onion[0]);
    this.bind(2, this.onion[1]);
    this.bind(3, this.map);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  readPixels(x: number, y: number, width: number, height: number): Uint8Array {
    const out = new Uint8Array(width * height * 4);
    if (this.lost || !this.plan) return out;
    const gl = this.gl;
    // The shown drawing buffer is not preserved, and drawing to it would present a new frame:
    // draw just the rectangle into an offscreen framebuffer and read that.
    const fb = gl.createFramebuffer();
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    this.render(this.plan, x, y + height, width, height);
    const flipped = new Uint8Array(out.length);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, flipped);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteRenderbuffer(rb);
    const row = width * 4;
    for (let r = 0; r < height; r++) out.set(flipped.subarray((height - 1 - r) * row, (height - r) * row), r * row);
    return out;
  }

  vectorContext(): CanvasRenderingContext2D {
    return (this.vectorCtx ??= this.vector());
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.forget();
    this.bytes = null;
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.layer.remove();
    releaseContext(this, this.registry);
  }
}
