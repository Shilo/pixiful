// WebGL 1 display backend (candidate D): the WebGL 2 design within WebGL 1
// limits. No texelFetch (NEAREST texture2D at texel centers instead), no
// UNPACK_ROW_LENGTH (a dirty rect narrower than the document is copied into
// a scratch buffer first), no gl_VertexID (a 3-vertex buffer), and fragment
// highp is optional on GLES 2 hardware.
import { makeVectorLayer, packUniforms, stageCanvas } from "./common.mjs";

const VS = `attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}`;

const FS = (precision) => `precision ${precision} float;
uniform vec4 u[10];uniform sampler2D art,onion;
float erf1(float x){float a=.147,x2=x*x;return sign(x)*sqrt(1.-exp(-x2*(1.2732395+a*x2)/(1.+a*x2)));}
float box(float x,float a,float b,float s){float k=.70710678/s;return .5*(erf1((b-x)*k)-erf1((a-x)*k));}
void main(){
vec2 V=u[0].xy,pan=u[0].zw,D=u[1].xy;float z=u[1].z,cell=u[1].w;
vec2 c=vec2(gl_FragCoord.x,V.y-gl_FragCoord.y),rel=c-pan,d=floor(rel/z);
vec3 col=u[4].rgb;
if(all(greaterThanEqual(d,vec2(0)))&&all(lessThan(d,D))){
vec2 k=floor(d/cell);col=mod(k.x+k.y,2.)<.5?u[5].rgb:u[6].rgb;
vec2 t=(d+.5)/D;
if(u[2].y>0.){vec4 n=texture2D(onion,t);col=mix(col,n.rgb,n.a*u[2].y);}
vec4 a=texture2D(art,t);col=mix(col,a.rgb,a.a);
if(u[2].x>0.){vec2 q=rel-.5,g=ceil(q/z);
if(g.x*z<q.x+1.&&g.x>=1.&&g.x<D.x)col=mix(col,u[7].rgb,u[7].a);
if(g.y*z<q.y+1.&&g.y>=1.&&g.y<D.y)col=mix(col,u[7].rgb,u[7].a);}
}else{
vec2 lo=pan,hi=pan+D*z;float s=u[2].w,e=u[2].z;
col=mix(col,u[9].rgb,u[9].a*box(c.x,lo.x,hi.x,s)*box(c.y,lo.y+u[3].x,hi.y+u[3].x,s));
if(all(greaterThanEqual(c,lo-e))&&all(lessThan(c,hi+e)))col=mix(col,u[8].rgb,u[8].a);
}
gl_FragColor=vec4(col,1);}`;

/** @param {HTMLElement} stage @param {{ width: number, height: number, marks?: Record<string, number> }} opts */
export async function create(stage, { width, height, marks }) {
  const canvas = stageCanvas(stage, width, height, 0);
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.pointerEvents = "none";
  const gl = /** @type {WebGLRenderingContext | null} */ (
    canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "default" })
  );
  if (!gl) {
    canvas.remove();
    throw new Error("WebGL is not available.");
  }
  if (marks) marks.context = performance.now();
  const vector = makeVectorLayer(stage, width, height);
  const uniforms = new Float32Array(40);
  const highp = (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? 0) > 0;
  let prog, loc, art, onion, empty;
  let docW = 0;
  let docH = 0;
  let hasOnion = false;
  let lost = false;
  let source = null;
  let scratch = new Uint8Array(0);

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  function texture(w, h, data = null) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return t;
  }
  function init() {
    prog = gl.createProgram();
    const fs = shader(gl.FRAGMENT_SHADER, FS(highp ? "highp" : "mediump"));
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "p");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`WebGL program: ${gl.getProgramInfoLog(prog) || gl.getShaderInfoLog(fs)}`);
    }
    gl.useProgram(prog);
    loc = gl.getUniformLocation(prog, "u");
    gl.uniform1i(gl.getUniformLocation(prog, "art"), 0);
    gl.uniform1i(gl.getUniformLocation(prog, "onion"), 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    empty = texture(1, 1);
    art = onion = null;
    docW = docH = 0;
    hasOnion = false;
  }
  init();
  if (marks) marks.program = performance.now();

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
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
    kind: "webgl1",
    split: true,
    canvas,
    gl,
    vector,
    highp,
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
      const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (w !== docW || h !== docH || !art) {
        if (art) gl.deleteTexture(art);
        art = texture(w, h, view);
        docW = w;
        docH = h;
        return;
      }
      gl.bindTexture(gl.TEXTURE_2D, art);
      if (!rect) return gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, view);
      const { x, y, w: rw, h: rh } = rect;
      let data;
      if (rw === w) data = view.subarray(y * w * 4, (y + rh) * w * 4);
      else {
        // No UNPACK_ROW_LENGTH in WebGL 1: gather the rect's rows first.
        if (scratch.length < rw * rh * 4) scratch = new Uint8Array(rw * rh * 4);
        for (let row = 0; row < rh; row++) {
          const from = ((y + row) * w + x) * 4;
          scratch.set(view.subarray(from, from + rw * 4), row * rw * 4);
        }
        data = scratch.subarray(0, rw * rh * 4);
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, data);
    },
    setOnion(bytes, w, h) {
      if (lost) return;
      if (onion) gl.deleteTexture(onion);
      onion = null;
      hasOnion = !!bytes;
      if (!bytes) return;
      gl.activeTexture(gl.TEXTURE1);
      onion = texture(w, h, new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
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
