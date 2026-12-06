// WebGL 2 display backend (candidate C). One full-screen triangle paints the
// whole pixel layer: bed, analytic artboard shadow, checker, onion, artwork,
// grid and edge hairline. The 2D vector layer is a separate canvas on top.
//
// Exactness (audit H5): the composite is uploaded as straight RGBA8 (not
// sRGB) with UNPACK_PREMULTIPLY_ALPHA_WEBGL = false and no color-space
// conversion, read with texelFetch, blended in the shader and written to an
// alpha:false drawing buffer. mix(base, art, 1.0) returns the art color, so
// opaque pixels reach the screen byte for byte; only translucent pixels
// over the checker go through float math.
import { makeVectorLayer, packUniforms, stageCanvas } from "./common.mjs";

const VS = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0,1);}`;

const FS = `#version 300 es
precision highp float;precision highp int;
uniform vec4 u[10];uniform sampler2D art,onion;out vec4 o;
float erf1(float x){float a=.147,x2=x*x;return sign(x)*sqrt(1.-exp(-x2*(1.2732395+a*x2)/(1.+a*x2)));}
float box(float x,float a,float b,float s){float k=.70710678/s;return .5*(erf1((b-x)*k)-erf1((a-x)*k));}
void main(){
vec2 V=u[0].xy,pan=u[0].zw,D=u[1].xy;float z=u[1].z,cell=u[1].w;
vec2 c=vec2(gl_FragCoord.x,V.y-gl_FragCoord.y),rel=c-pan,d=floor(rel/z);
vec3 col=u[4].rgb;
if(all(greaterThanEqual(d,vec2(0)))&&all(lessThan(d,D))){
vec2 k=floor(d/cell);col=mod(k.x+k.y,2.)<.5?u[5].rgb:u[6].rgb;
ivec2 t=ivec2(d);
if(u[2].y>0.){vec4 n=texelFetch(onion,t,0);col=mix(col,n.rgb,n.a*u[2].y);}
vec4 a=texelFetch(art,t,0);col=mix(col,a.rgb,a.a);
if(u[2].x>0.){vec2 q=rel-.5,g=ceil(q/z);
if(g.x*z<q.x+1.&&g.x>=1.&&g.x<D.x)col=mix(col,u[7].rgb,u[7].a);
if(g.y*z<q.y+1.&&g.y>=1.&&g.y<D.y)col=mix(col,u[7].rgb,u[7].a);}
}else{
vec2 lo=pan,hi=pan+D*z;float s=u[2].w,e=u[2].z;
col=mix(col,u[9].rgb,u[9].a*box(c.x,lo.x,hi.x,s)*box(c.y,lo.y+u[3].x,hi.y+u[3].x,s));
if(all(greaterThanEqual(c,lo-e))&&all(lessThan(c,hi+e)))col=mix(col,u[8].rgb,u[8].a);
}
o=vec4(col,1);}`;

/** @param {HTMLElement} stage @param {{ width: number, height: number, marks?: Record<string, number> }} opts */
export async function create(stage, { width, height, marks }) {
  const canvas = stageCanvas(stage, width, height, 0);
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.pointerEvents = "none";
  const gl = /** @type {WebGL2RenderingContext | null} */ (
    canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "default" })
  );
  if (!gl) {
    canvas.remove();
    throw new Error("WebGL 2 is not available.");
  }
  if (marks) marks.context = performance.now();
  const vector = makeVectorLayer(stage, width, height);
  const uniforms = new Float32Array(40);
  let prog, loc, art, onion, empty;
  let docW = 0;
  let docH = 0;
  let hasOnion = false;
  let lost = false;
  /** @type {Uint8ClampedArray | Uint8Array | null} last full source, re-uploaded after a context restore */
  let source = null;

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  function texture() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function init() {
    prog = gl.createProgram();
    const vs = shader(gl.VERTEX_SHADER, VS);
    const fs = shader(gl.FRAGMENT_SHADER, FS);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`WebGL 2 program: ${gl.getProgramInfoLog(prog) || gl.getShaderInfoLog(fs)}`);
    }
    gl.useProgram(prog);
    loc = gl.getUniformLocation(prog, "u");
    gl.uniform1i(gl.getUniformLocation(prog, "art"), 0);
    gl.uniform1i(gl.getUniformLocation(prog, "onion"), 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    empty = texture();
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
    art = onion = null;
    docW = docH = 0;
    hasOnion = false;
    gl.bindVertexArray(gl.createVertexArray());
  }
  init();
  if (marks) marks.program = performance.now();

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault(); // without this no webglcontextrestored ever fires
    lost = true;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    const w = docW;
    const h = docH;
    init();
    if (source) backend.upload(source, w, h, null);
  });

  const backend = {
    kind: "webgl2",
    split: true,
    canvas,
    gl,
    vector,
    get lost() {
      return lost || gl.isContextLost();
    },
    resize(w, h) {
      canvas.width = vector.canvas.width = w;
      canvas.height = vector.canvas.height = h;
    },
    upload(bytes, w, h, rect) {
      if (lost) return;
      source = bytes;
      gl.activeTexture(gl.TEXTURE0);
      if (w !== docW || h !== docH || !art) {
        if (art) gl.deleteTexture(art);
        art = texture();
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
        docW = w;
        docH = h;
        rect = null;
      } else gl.bindTexture(gl.TEXTURE_2D, art);
      const r = rect ?? { x: 0, y: 0, w, h };
      // Upload the dirty rect straight out of the full-width buffer: no JS copy.
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, w);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, r.x);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, r.y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    },
    setOnion(bytes, w, h) {
      if (lost) return;
      if (onion) gl.deleteTexture(onion);
      onion = null;
      hasOnion = !!bytes;
      if (!bytes) return;
      gl.activeTexture(gl.TEXTURE1);
      onion = texture();
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    },
    /** @param {import("./common.mjs").FramePlan} p */
    drawPixels(p) {
      if (lost) return;
      packUniforms(p, uniforms);
      if (!hasOnion) uniforms[9] = 0;
      gl.viewport(0, 0, p.width, p.height);
      gl.uniform4fv(loc, uniforms);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, art ?? empty);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, onion ?? empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    beginVector() {
      vector.setTransform(1, 0, 0, 1, 0, 0);
      vector.clearRect(0, 0, vector.canvas.width, vector.canvas.height);
    },
    destroy() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
      vector.canvas.remove();
    },
  };
  return backend;
}
