// WebGL 2 GPU-compositing prototype for large documents. Every layer cel is
// one slice of an RGBA8UI 2D array texture; the fragment shader composites
// the stack per screen pixel and then paints it over the checker like the
// display backend. A stroke uploads only the dirty rect of the one layer it
// changed, and a frame switch uploads N layers instead of running the JS
// full recomposite.
//
// mode 0: Aseprite's integer blendNormal (src/core/blend.ts), bit-exact in
//         integer math (01-render-backends.md section 5).
// mode 1: a float port of Pixiful's blendOver (src/core/color.ts), the
//         compositor normal layers use today; fp32 cannot match JS doubles.
// out 1/2: debug outputs of the raw composite RGB / alpha for exactness tests.
import { makeVectorLayer, packUniforms, stageCanvas } from "./common.mjs";

const VS = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0,1);}`;

const FS = `#version 300 es
precision highp float;precision highp int;precision highp usampler2DArray;
uniform vec4 u[10];uniform ivec4 cfg;uniform uvec4 op[2];uniform vec4 opf[2];
uniform usampler2DArray layers;out vec4 o;
uint m8(uint a,uint b){uint t=a*b+128u;return((t>>8)+t)>>8;}
uvec4 bn(uvec4 B,uvec4 S,uint p){
if(B.a==0u)return uvec4(S.rgb,m8(S.a,p));
if(S.a==0u)return B;
uint Sa=m8(S.a,p),Ra=Sa+B.a-m8(B.a,Sa);
ivec3 b=ivec3(B.rgb),d=(ivec3(S.rgb)-b)*int(Sa);
return uvec4(uvec3(b+sign(d)*ivec3(uvec3(abs(d))/Ra)),Ra);}
uvec4 bo(uvec4 D,uvec4 S,float p){
float sa=float(S.a)/255.*p;if(sa<=0.)return D;if(sa>=1.)return S;
float da=float(D.a)/255.,oa=sa+da*(1.-sa);if(oa<=0.)return uvec4(0);
return uvec4(floor((vec3(S.rgb)*sa+vec3(D.rgb)*da*(1.-sa))/oa+.5),floor(oa*255.+.5));}
float erf1(float x){float a=.147,x2=x*x;return sign(x)*sqrt(1.-exp(-x2*(1.2732395+a*x2)/(1.+a*x2)));}
float box(float x,float a,float b,float s){float k=.70710678/s;return .5*(erf1((b-x)*k)-erf1((a-x)*k));}
void main(){
vec2 V=u[0].xy,pan=u[0].zw,D=u[1].xy;float z=u[1].z,cell=u[1].w;
vec2 c=vec2(gl_FragCoord.x,V.y-gl_FragCoord.y),rel=c-pan,d=floor(rel/z);
vec3 col=u[4].rgb;
if(all(greaterThanEqual(d,vec2(0)))&&all(lessThan(d,D))){
ivec2 t=ivec2(d);uvec4 m=uvec4(0);
for(int i=0;i<cfg.x;i++){uvec4 s=texelFetch(layers,ivec3(t,i),0);
if(s!=uvec4(0))m=cfg.y==0?bn(m,s,op[i>>2][i&3]):bo(m,s,opf[i>>2][i&3]);}
if(cfg.z==1){o=vec4(vec3(m.rgb)/255.,1);return;}
if(cfg.z==2){o=vec4(vec3(float(m.a)/255.),1);return;}
vec2 k=floor(d/cell);col=mod(k.x+k.y,2.)<.5?u[5].rgb:u[6].rgb;
vec4 a=vec4(m)/255.;col=mix(col,a.rgb,a.a);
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
    canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false })
  );
  if (!gl) {
    canvas.remove();
    throw new Error("WebGL 2 is not available.");
  }
  if (marks) marks.context = performance.now();
  const vector = makeVectorLayer(stage, width, height);
  const uniforms = new Float32Array(40);
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`WebGL 2 shader: ${gl.getShaderInfoLog(s)}`);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`WebGL 2 program: ${gl.getProgramInfoLog(prog)}`);
  gl.useProgram(prog);
  const loc = { u: gl.getUniformLocation(prog, "u"), cfg: gl.getUniformLocation(prog, "cfg"), op: gl.getUniformLocation(prog, "op"), opf: gl.getUniformLocation(prog, "opf") };
  gl.uniform1i(gl.getUniformLocation(prog, "layers"), 0);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.bindVertexArray(gl.createVertexArray());
  if (marks) marks.program = performance.now();
  let tex = null;
  let docW = 0;
  let docH = 0;
  let count = 0;
  const op = new Uint32Array(8);
  const opf = new Float32Array(8);
  let mode = 0;
  let out = 0;

  return {
    kind: "webgl2-layers",
    split: true,
    layered: true,
    canvas,
    gl,
    vector,
    get lost() {
      return gl.isContextLost();
    },
    set mode(m) {
      mode = m;
    },
    set debugOutput(o) {
      out = o;
    },
    resize(w, h) {
      canvas.width = vector.canvas.width = w;
      canvas.height = vector.canvas.height = h;
    },
    /** Allocate the layer stack. opacities are 0..1 like Layer.opacity. */
    setLayers(n, w, h, opacities) {
      if (tex) gl.deleteTexture(tex);
      tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8UI, w, h, n);
      docW = w;
      docH = h;
      count = n;
      opacities.forEach((o, i) => {
        op[i] = Math.round(o * 255); // quantized in JS, as blend.ts does (01 section 5)
        opf[i] = o;
      });
    },
    /** Upload one layer's cel (Uint32Array or bytes of w*h RGBA), dirty rect or all. */
    uploadLayer(i, data, rect) {
      const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const r = rect ?? { x: 0, y: 0, w: docW, h: docH };
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, docW);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, r.x);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, r.y);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, r.x, r.y, i, r.w, r.h, 1, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, bytes);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    },
    /** @param {import("./common.mjs").FramePlan} p */
    drawPixels(p) {
      packUniforms(p, uniforms);
      gl.viewport(0, 0, p.width, p.height);
      gl.uniform4fv(loc.u, uniforms);
      gl.uniform4i(loc.cfg, count, mode, out, 0);
      gl.uniform4uiv(loc.op, op);
      gl.uniform4fv(loc.opf, opf);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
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
}
