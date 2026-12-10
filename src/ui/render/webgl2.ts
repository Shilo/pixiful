/**
 * WebGL 2 backend. The lifecycle (`lifecycle.ts`) creates it in an idle task after a Canvas 2D first
 * frame, because a first context is slow to create in some engines, or at mount when a removed
 * editor's spare context can be adopted (about 1 ms). One full-screen triangle paints the whole
 * pixel layer: bed, analytic artboard shadow, checker, onion, artwork, pixel grid and edge hairline.
 * The vector overlays stay on the top canvas, which becomes transparent above this one.
 *
 * Exactness: the composite is uploaded as straight RGBA8 (not sRGB) with no premultiplication and
 * no color conversion, read with `texelFetch` and written to an opaque (`alpha: false`) drawing
 * buffer, and `mix(base, art, 1.0)` is the art color, so opaque artwork reaches the screen byte for
 * byte. The document pixel under each device pixel comes from lookup tables computed in JS with the
 * hit-testing formula `floor((device + 0.5 - pan) / zoom)`, so the pixel painted is the pixel a
 * click hits at every zoom (Canvas 2D's scaled `drawImage` can pick a neighbour at fractional zoom).
 *
 * Its canvas sits in a closed shadow root of an `aria-hidden`, `pointer-events: none` layer after
 * the top canvas, so `.stage canvas` still names only the input canvas. Results:
 * docs/research/stack-refactor/11-webgl2-backend.md.
 */
import type { Rect } from "../../core/index.js";
import {
  acquireContext, BackendRefused, contextRegistry, fitsTexture, genericRenderer, holdSpare, releaseContext, reserveContext, softwareRenderer, takeSpareSlot,
  unreserveContext, waitForContext, type BackendHost, type ContextRegistry, type GpuBackend, type GpuProvider, type OnionLayer,
} from "./backend.js";
import { DeviceMap, packUniforms, snapshot } from "./gpu-shared.js";
import { samePixels, type FramePlan } from "./plan.js";

const VS = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0,1);}`;

// u[0] view (W, H, panX, panY)    u[1] doc (docW, docH, zoom, checker cell in doc px)
// u[2] (grid, onion 0 alpha, edge, shadow sigma)    u[3] (shadow offset y, onion 1 alpha, art visible, 0)
// u[4..9] bed, checkA, checkB, grid, edge, shadow (0..1 straight RGBA)
// The shadow is computed only within 3 sigma of the artboard: past it, it is under 0.14% of the shadow
// color (0.35 of one 8-bit step at most), so over an opaque bed no byte changes, and most bed pixels
// skip its four erf terms.
// u[10] (first column, last row + 1) of the target: (0, H) on screen, a sub-rectangle for a readback;
//   zw: the lookup offsets of entry 0 (DeviceMap.lo): column x reads entry x - panX - u[10].z
const FS = `#version 300 es
precision highp float;precision highp int;
uniform vec4 u[11];uniform highp isampler2D map;uniform sampler2D art,on0,on1;out vec4 o;
float erf1(float x){float a=.147,x2=x*x;return sign(x)*sqrt(1.-exp(-x2*(1.2732395+a*x2)/(1.+a*x2)));}
float box(float x,float a,float b,float s){float k=.70710678/s;return .5*(erf1((b-x)*k)-erf1((a-x)*k));}
void main(){
vec2 pan=u[0].zw,D=u[1].xy;float z=u[1].z;
ivec2 p=ivec2(int(gl_FragCoord.x+u[10].x),int(u[10].y-gl_FragCoord.y));vec2 c=vec2(p)+.5;
ivec2 m=p-ivec2(pan)-ivec2(u[10].zw),n=textureSize(map,0);
ivec2 d=ivec2(m.x>=0&&m.x<n.x?texelFetch(map,ivec2(m.x,0),0).r:-1,m.y>=0&&m.y<n.x?texelFetch(map,ivec2(m.y,1),0).r:-1);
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
vec2 lo=pan,hi=pan+D*z;float s=u[2].w,e=u[2].z,r=3.*s,oy=u[3].x;
if(c.x>lo.x-r&&c.x<hi.x+r&&c.y>lo.y+oy-r&&c.y<hi.y+oy+r)
col=mix(col,u[9].rgb,u[9].a*box(c.x,lo.x,hi.x,s)*box(c.y,lo.y+oy,hi.y+oy,s));
if(all(greaterThanEqual(c,lo-e))&&all(lessThan(c,hi+e)))col=mix(col,u[8].rgb,u[8].a);
}
o=vec4(col,1);}`;

export interface WebGL2Options {
  /** Refuse software rendering (`failIfMajorPerformanceCaveat`): true for `auto`. */
  refuseCaveat: boolean;
  registry: ContextRegistry;
  /** The document size the backend must be able to show. */
  docWidth: number;
  docHeight: number;
  /** Names the editor across re-created backends, for the registry's back-off (default: this backend). */
  key?: object;
  /** The editor is in view: it may take over a slot kept for an editor scrolled away (default true). */
  inView?: boolean;
}

export class WebGL2Backend implements GpuBackend {
  readonly kind = "webgl2" as const;
  readonly sharesTopCanvas = false;
  onLost: (() => void) | null = null;
  onRestored: (() => void) | null = null;
  readonly maxTextureSize: number;
  private readonly layer: HTMLElement;
  #canvas: HTMLCanvasElement;
  #gl: WebGL2RenderingContext;
  #vector: () => CanvasRenderingContext2D;
  #vectorCtx: CanvasRenderingContext2D | null = null;
  #registry: ContextRegistry;
  #uniforms = new Float32Array(44);
  #loc: WebGLUniformLocation | null = null;
  #art: WebGLTexture | null = null;
  #onion: WebGLTexture[] = [];
  #onionAlpha: number[] = [];
  #empty: WebGLTexture | null = null;
  #map: WebGLTexture | null = null;
  /** The device-pixel lookup rows (`gpu-shared.ts`). */
  #lookup = new DeviceMap();
  /** The largest drawing buffer this context shows: texture and viewport limits per side. */
  #maxScreen: [number, number];
  /** The area of a drawing buffer the browser clamped (browsers clamp by area as well as by side). */
  #maxArea = Infinity;
  #kept = new Map<string, WebGLTexture>();
  #fbo: [WebGLFramebuffer | null, WebGLFramebuffer | null] = [null, null];
  #bytes: Uint8ClampedArray | null = null;
  #docW = 0;
  #docH = 0;
  /** The context or device was lost: it draws nothing until restored (WebGL 2) or replaced. */
  lost = false;
  /** The last plan drawn, and whether anything changed since (null plan: draw). */
  #plan: FramePlan | null = null;
  #dirty = true;
  #offs: Array<() => void> = [];
  /** Created to refuse software rendering (`auto`): a spare context is reused only alike. */
  #refuseCaveat: boolean;
  /** The editor's registry key (back-off and reservations). */
  #key: object;

  /** `vector` gets the top canvas's 2D context (taken on first use, so the façade sets its attributes). */
  constructor(host: BackendHost, vector: () => CanvasRenderingContext2D, opts: WebGL2Options) {
    this.#vector = vector;
    this.#registry = opts.registry;
    this.#refuseCaveat = opts.refuseCaveat;
    this.#key = opts.key ?? this;
    // A spare context made alike is adopted in its own slot, so the editor takes no new one.
    const kept = takeSpare(opts.refuseCaveat, opts.registry);
    if (!acquireContext(this, opts.registry, this.#key, undefined, opts.inView ?? true)) {
      if (kept) keepSpare(kept, opts.registry);
      throw new BackendRefused("webgl2", "budget");
    }
    if (kept) {
      // The context of an editor that went away: no context creation, compile or link.
      ({ layer: this.layer, canvas: this.#canvas, gl: this.#gl, maxTextureSize: this.maxTextureSize, maxScreen: this.#maxScreen } = kept);
      ({ loc: this.#loc, empty: this.#empty, map: this.#map, fbo: this.#fbo, maxArea: this.#maxArea } = kept);
      // Shown, whatever the editor before left it as.
      this.layer.style.display = "";
      if (!this.fits(opts.docWidth, opts.docHeight)) {
        this.destroy(); // kept again for an editor whose document fits
        throw new BackendRefused("webgl2", "texture-size");
      }
      this.#attach(host);
      return;
    }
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
      throw new BackendRefused("webgl2", typeof WebGL2RenderingContext === "undefined" || !opts.refuseCaveat ? "unsupported" : "caveat");
    }
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as ArrayLike<number> | null;
    // The lookup texture is at least as wide as the longer screen side, so the texture size bounds both.
    this.#maxScreen = [Math.min(this.maxTextureSize, viewport?.[0] ?? Infinity), Math.min(this.maxTextureSize, viewport?.[1] ?? Infinity)];
    this.layer = layer;
    this.#canvas = canvas;
    this.#gl = gl;
    try {
      // Some browsers (headless Chromium on SwiftShader) do not report software rendering as a
      // major performance caveat: refuse it by name for `auto` too.
      const refusal = opts.refuseCaveat && softwareRenderer(this.#rendererName())
        ? "caveat"
        : !this.fits(opts.docWidth, opts.docHeight) ? "texture-size" : null;
      if (refusal) throw new BackendRefused("webgl2", refusal);
      this.#init();
    } catch (error) {
      // Free the context and the budget slot before reporting why.
      this.destroy();
      throw error;
    }
    this.#attach(host);
  }

  /** Inserts the layer under the stage and watches the context. */
  #attach(host: BackendHost): void {
    const canvas = this.#canvas;
    host.canvas.after(this.layer);
    const listen = (type: string, fn: (e: Event) => void) => {
      canvas.addEventListener(type, fn);
      this.#offs.push(() => canvas.removeEventListener(type, fn));
    };
    listen("webglcontextlost", (e) => {
      e.preventDefault(); // without this no webglcontextrestored ever fires
      this.lost = true;
      this.#forget();
      this.onLost?.();
    });
    listen("webglcontextrestored", () => {
      this.lost = false;
      this.#init();
      this.onRestored?.();
    });
  }

  fits(width: number, height: number): boolean {
    return fitsTexture(this.maxTextureSize, width, height);
  }

  fitsScreen(width: number, height: number): boolean {
    return width <= this.#maxScreen[0] && height <= this.#maxScreen[1] && width * height <= this.#maxArea;
  }

  /** The GPU's name: `RENDERER`, or the unmasked one where `RENDERER` is generic (Chromium). */
  #rendererName(): string {
    const gl = this.#gl;
    const name = String(gl.getParameter(gl.RENDERER) ?? "");
    if (!genericRenderer(name)) return name;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "") : name;
  }

  #texture(unit: number): WebGLTexture {
    const gl = this.#gl;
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
  #init(): void {
    const gl = this.#gl;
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
    this.#loc = gl.getUniformLocation(prog, "u");
    ["art", "on0", "on1", "map"].forEach((name, i) => gl.uniform1i(gl.getUniformLocation(prog, name), i));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    this.#empty = this.#texture(0);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
    this.#map = this.#texture(3);
    this.#fbo = [gl.createFramebuffer(), gl.createFramebuffer()];
    gl.bindVertexArray(gl.createVertexArray());
    this.#forget();
  }

  /** Drops every texture reference (the context is gone or rebuilt): the façade re-uploads. */
  #forget(): void {
    this.#art = null;
    this.#onion = [];
    this.#onionAlpha = [];
    this.#kept.clear();
    this.#lookup.reset();
    this.#docW = this.#docH = 0;
    this.#plan = null;
    this.#dirty = true;
  }

  resize(width: number, height: number): void {
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
    this.#dirty = true;
    // A browser may give a smaller drawing buffer than asked (memory limits): remember the limit,
    // so `fitsScreen` turns false and the façade shows this screen with Canvas 2D.
    const gl = this.#gl;
    if (this.lost || gl.isContextLost()) return;
    const given = gl.drawingBufferWidth * gl.drawingBufferHeight;
    if (given < width * height) this.#maxArea = Math.min(this.#maxArea, given);
  }

  setVisible(on: boolean): void {
    this.layer.style.display = on ? "" : "none";
    if (!on) this.#canvas.width = this.#canvas.height = 1;
    this.#dirty = true;
  }

  setArt(bytes: Uint8ClampedArray, width: number, height: number): void {
    this.#bytes = bytes;
    this.dropFrames();
    this.setOnion(null);
    if (this.lost) return;
    const gl = this.#gl;
    if (width !== this.#docW || height !== this.#docH || !this.#art) {
      if (this.#art) gl.deleteTexture(this.#art);
      this.#art = this.#texture(0);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
      this.#docW = width;
      this.#docH = height;
    }
    this.#dirty = true;
  }

  uploadArt(rect: Rect | null): void {
    const bytes = this.#bytes;
    if (this.lost || !bytes || !this.#art) return;
    const gl = this.#gl;
    const w = this.#docW;
    const r = rect ?? { x: 0, y: 0, w, h: this.#docH };
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#art);
    // The dirty rectangle straight out of the full-width buffer: no JS copy.
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, w);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, r.x);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, r.y);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    this.#dirty = true;
  }

  setOnion(layers: readonly OnionLayer[] | null): void {
    const gl = this.#gl;
    // The editor shows at most two neighbours (previous, next); they blend in order under the art.
    const want = layers && !this.lost ? Math.min(2, layers.length) : 0;
    // Textures are document-sized (setArt drops them on a new size): reuse what is there.
    for (const t of this.#onion.splice(want)) gl.deleteTexture(t);
    this.#onionAlpha.length = 0;
    this.#dirty = true;
    for (let i = 0; i < want; i++) {
      const { bytes, alpha } = layers![i]!;
      let t = this.#onion[i];
      if (t) {
        gl.activeTexture(gl.TEXTURE1 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      } else {
        t = this.#texture(1 + i);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.#docW, this.#docH);
        this.#onion.push(t);
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.#docW, this.#docH, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      this.#onionAlpha.push(alpha);
    }
  }

  /** Copies one document-sized texture into another on the GPU. */
  #copy(from: WebGLTexture, to: WebGLTexture): void {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.#fbo[0]);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.#fbo[1]);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0);
    gl.blitFramebuffer(0, 0, this.#docW, this.#docH, 0, 0, this.#docW, this.#docH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  keepFrame(id: string): boolean {
    if (this.lost || !this.#art) return false;
    const gl = this.#gl;
    const t = this.#texture(4);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.#docW, this.#docH);
    // Copy on the GPU: no second upload of the frame.
    this.#copy(this.#art, t);
    const old = this.#kept.get(id);
    if (old) gl.deleteTexture(old);
    this.#kept.set(id, t);
    return true;
  }

  showFrame(id: string): boolean {
    const t = this.#kept.get(id);
    if (!t || this.lost || !this.#art) return false;
    // Into the artwork texture, as Canvas 2D copies into its composite: a later dirty-rectangle
    // upload then lands on the frame shown, not on whatever was uploaded before.
    this.#copy(t, this.#art);
    this.#dirty = true;
    return true;
  }

  dropFrames(): void {
    for (const t of this.#kept.values()) this.#gl.deleteTexture(t);
    this.#kept.clear();
  }

  /** The column and row lookup (`DeviceMap`): uploads the tables a view change rewrote. */
  #updateMap(p: FramePlan): void {
    const lookup = this.#lookup;
    const change = lookup.update(p, this.maxTextureSize);
    if (change === "same") return;
    const { width: w, data } = lookup;
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.#map);
    // The texture is reallocated on a new screen size; otherwise only the filled entries of the
    // rewritten rows are uploaded.
    if (change === "fresh") gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32I, w, 2, 0, gl.RED_INTEGER, gl.INT, data);
    else {
      for (const a of [0, 1] as const) {
        if (change !== "xy" && change !== (a ? "y" : "x")) continue;
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a, lookup.len[a]!, 1, gl.RED_INTEGER, gl.INT, data, a * w);
      }
    }
  }

  drawPixels(plan: FramePlan): void {
    if (this.lost) return;
    // Overlay-only frames leave the GPU canvas alone: it keeps showing the last frame.
    if (!this.#dirty && samePixels(this.#plan, plan)) return;
    this.#plan = plan;
    this.#dirty = false;
    this.#render(plan);
  }

  #bind(unit: number, tex: WebGLTexture | null | undefined): void {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex ?? this.#empty);
  }

  /** Draws the plan to the bound framebuffer, whose pixel (0, 0) is screen column `x0`, row `rowEnd - 1`. */
  #render(p: FramePlan, x0 = 0, rowEnd = p.height, width = p.width, height = p.height): void {
    const gl = this.#gl;
    this.#updateMap(p);
    const u = this.#uniforms;
    packUniforms(p, this.#onionAlpha, u);
    u[40] = x0;
    u[41] = rowEnd;
    u[42] = this.#lookup.lo[0]!;
    u[43] = this.#lookup.lo[1]!;
    gl.viewport(0, 0, width, height);
    gl.uniform4fv(this.#loc, u);
    this.#bind(0, this.#art);
    this.#bind(1, this.#onion[0]);
    this.#bind(2, this.#onion[1]);
    this.#bind(3, this.#map);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Draws the last plan to the canvas again and reads it back in this same task, as presented (tests). */
  readPresented(x: number, y: number, width: number, height: number): Uint8Array {
    if (this.lost || !this.#plan) return new Uint8Array(width * height * 4);
    this.#render(this.#plan);
    return snapshot(this.#canvas, x, y, width, height);
  }

  readPixels(x: number, y: number, width: number, height: number): Uint8Array {
    const out = new Uint8Array(width * height * 4);
    if (this.lost || !this.#plan) return out;
    const gl = this.#gl;
    // The shown drawing buffer is not preserved, and drawing to it would present a new frame:
    // draw just the rectangle into an offscreen framebuffer and read that.
    const fb = gl.createFramebuffer();
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    this.#render(this.#plan, x, y + height, width, height);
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
    return (this.#vectorCtx ??= this.#vector());
  }

  /**
   * Frees the context, or with `keep` (an editor removed; see `webgl2Provider`) keeps it for the
   * next editor (see `keepSpare`) when it works and has its program built, unless the page is hidden
   * (a hidden page frees its GPU memory), one is kept already, or its canvas stands by hidden
   * (shrunk to 1 × 1 under Canvas 2D, for a screen too large for it).
   */
  destroy(keep = true): void {
    for (const off of this.#offs) off();
    this.#offs.length = 0;
    const gl = this.#gl;
    const reuse = keep && !this.lost && !!this.#loc && !gl.isContextLost() && globalThis.document?.visibilityState !== "hidden" && !spare &&
      this.layer.style.display !== "none";
    if (reuse) {
      // Only the program, the 1 × 1 stand-in, the lookup and the copy framebuffers stay.
      for (const t of [this.#art, ...this.#onion, ...this.#kept.values()]) if (t) gl.deleteTexture(t);
    }
    this.#forget();
    this.#bytes = null;
    this.layer.remove();
    releaseContext(this, this.#registry);
    if (reuse) {
      // The drawing buffer keeps its size: resizing it costs about 1 ms each way in Chromium, and
      // the next editor is usually the same size. It draws every pixel in the task that inserts it.
      keepSpare({
        layer: this.layer, canvas: this.#canvas, gl, maxTextureSize: this.maxTextureSize, maxScreen: this.#maxScreen, maxArea: this.#maxArea,
        loc: this.#loc, empty: this.#empty, map: this.#map, fbo: this.#fbo, refuseCaveat: this.#refuseCaveat,
      }, this.#registry);
    } else gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.#loc = null;
  }
}

/** What a spare context keeps: everything `init` built, and the limits read at creation. */
interface Spare {
  layer: HTMLElement;
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  maxTextureSize: number;
  maxScreen: [number, number];
  maxArea: number;
  loc: WebGLUniformLocation | null;
  empty: WebGLTexture | null;
  map: WebGLTexture | null;
  fbo: [WebGLFramebuffer | null, WebGLFramebuffer | null];
  refuseCaveat: boolean;
}

/**
 * How long (ms) the context of a removed editor stays spare. Creating a context and building the
 * program, then losing the context on removal, cost about 3.3 ms of main thread per editor in
 * Chromium on Windows (getContext 1.7, link 0.9, loseContext 0.7); an editor mounted within this
 * time takes the spare instead (hosts like PixelDoll mount editors on demand).
 * docs/research/stack-refactor/18-before-after.md, "WebGL 2 warm mount".
 */
export const SPARE_CONTEXT_MS = 5000;

/**
 * At most one spare context per copy of Pixiful. It holds a slot of the page-wide budget, which
 * protects host contexts (PixelDoll's WebGL 2 stage) from eviction: the next editor adopts it in
 * that slot, and any editor that needs a slot while the budget is spent loses it first
 * (`acquireContext`). It draws nothing; it holds its drawing buffer, 4 bytes per device pixel of the
 * removed editor's stage, and a few small textures, and is lost after `SPARE_CONTEXT_MS`.
 */
let spare: (Spare & { registry: ContextRegistry; slot: object; timer: ReturnType<typeof setTimeout> }) | null = null;

const loseGl = (gl: WebGL2RenderingContext): void => void gl.getExtension("WEBGL_lose_context")?.loseContext();

/** Keeps `s` as the spare in a free slot of `registry`, or loses it when the budget is spent. */
function keepSpare(s: Spare, registry: ContextRegistry): void {
  const slot = {};
  const lose = (): void => {
    if (spare?.slot === slot) {
      clearTimeout(spare.timer);
      spare = null;
    }
    loseGl(s.gl);
  };
  if (!holdSpare(slot, lose, registry)) return loseGl(s.gl);
  spare = { ...s, registry, slot, timer: setTimeout(() => releaseSpareContext(), SPARE_CONTEXT_MS) };
  releaseOnHide();
}

/** The document whose `visibilitychange` releases the spare: a hidden page keeps none, whichever editors remain. */
let watched: Document | null = null;

function releaseOnHide(): void {
  const doc = globalThis.document;
  if (!doc?.addEventListener || watched === doc) return;
  watched = doc;
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState === "hidden") releaseSpareContext();
  });
}

/** The spare context, when there is one created alike in `registry` and still working; its slot is freed for the caller. */
function takeSpare(refuseCaveat: boolean, registry: ContextRegistry): Spare | null {
  const s = spare;
  if (!s || s.refuseCaveat !== refuseCaveat || s.registry !== registry) return null;
  clearTimeout(s.timer);
  spare = null;
  if (s.gl.isContextLost()) {
    releaseContext(s.slot, registry);
    return null;
  }
  takeSpareSlot(s.slot, registry);
  return s;
}

/** Loses the spare context now and frees its slot (its timeout, a hidden page, tests). */
export function releaseSpareContext(): void {
  const s = spare;
  if (!s) return;
  clearTimeout(s.timer);
  spare = null;
  releaseContext(s.slot, s.registry);
  loseGl(s.gl);
}

/**
 * WebGL 2 for one editor (`key` names it in the page-wide registry). It owns the spare and
 * reservation policy: only a removed editor's context may be kept spare; a parked editor's slot
 * is reserved for its return (before the context is freed, so the slot is never free in between);
 * a suspended editor, and a stand-in that WebGPU or Canvas 2D replaced, keep nothing.
 */
export function webgl2Provider(host: BackendHost, vector: () => CanvasRenderingContext2D, refuseCaveat: boolean, key: object): GpuProvider<"webgl2", GpuBackend> {
  return {
    kind: "webgl2",
    create: (docWidth, docHeight, inView) => new WebGL2Backend(host, vector, { refuseCaveat, registry: contextRegistry(), docWidth, docHeight, key, inView }),
    release: (gpu, why) => {
      if (why === "park") reserveContext(key);
      (gpu as WebGL2Backend).destroy(why === "remove");
    },
    hasSpare: () => !!spare && spare.refuseCaveat === refuseCaveat && spare.registry === contextRegistry(),
    unreserve: () => unreserveContext(key),
    waitForSlot: (retry) => waitForContext(retry),
  };
}
