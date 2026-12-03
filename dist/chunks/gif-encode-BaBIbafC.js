import { encodeGif as e } from "../core.js";
// src/core/gif.worker.ts?worker&inline
var t = "(function(){function e(e,a,o,s={}){if(!o.length)throw Error(`GIF needs at least one frame`);let c=Math.max(1,Math.floor(s.scale??1)),l=e*c,u=a*c;if(l>65535||u>65535)throw RangeError(`GIF dimensions exceed 65535`);let d=e=>e>>>24>=128,f=/* @__PURE__ */ new Set,p=!1;for(let e of o)for(let t=0;t<e.data.length;t++){let n=e.data[t];d(n)?f.add(n&16777215):p=!0}let m=p?255:256,h=[...f],g;if(h.length<=m){let e=/* @__PURE__ */ new Map,t=+!!p;h.forEach((n,r)=>e.set(n,r+t)),g=t=>e.get(t)}else{h=r(h,m);let e=/* @__PURE__ */ new Map,t=+!!p;g=n=>{let r=e.get(n);return r===void 0&&(r=i(h,n)+t,e.set(n,r)),r}}let _=+!!p+h.length,v=1;for(;1<<v<Math.max(2,_);)v++;let y=1<<v,b=new n;b.str(`GIF89a`),b.u16(l),b.u16(u),b.u8(240|v-1),b.u8(0),b.u8(0);let x=new Uint8Array(y*3);h.forEach((e,t)=>{let n=(t+ +!!p)*3;x[n]=e&255,x[n+1]=e>>>8&255,x[n+2]=e>>>16&255}),b.bytes(x),o.length>1&&(b.bytes([33,255,11]),b.str(`NETSCAPE2.0`),b.bytes([3,1]),b.u16(s.loop??0),b.u8(0));let S=Math.max(2,v),C=new Uint8Array(l*u);for(let n of o){b.bytes([33,249,4,8|!!p]),b.u16(Math.max(2,Math.round(n.duration/10))),b.u8(0),b.u8(0),b.u8(44),b.u16(0),b.u16(0),b.u16(l),b.u16(u),b.u8(0);for(let t=0;t<u;t++){let r=t/c|0;for(let i=0;i<l;i++){let a=n.data[r*e+(i/c|0)];C[t*l+i]=d(a)?g(a&16777215):0}}b.u8(S),t(C,S,b)}return b.u8(59),b.result()}function t(e,t,n){let r=1<<t,i=r+1,a=t+1,o=(1<<a)-1,s=i+1,c=!1,l=/* @__PURE__ */ new Map,u=/* @__PURE__ */ new Uint8Array(255),d=0,f=0,p=0,m=e=>{u[d++]=e,d===255&&(n.u8(255),n.bytes(u),d=0)},h=e=>{for(f|=e<<p,p+=a;p>=8;)m(f&255),f>>>=8,p-=8;c?(a=t+1,o=(1<<a)-1,c=!1):s>o&&(a++,o=a===12?4096:(1<<a)-1)};h(r);let g=e[0];for(let t=1;t<e.length;t++){let n=e[t],a=g*256+n,o=l.get(a);o===void 0?(h(g),g=n,s<4096?l.set(a,s++):(l.clear(),s=i+1,c=!0,h(r))):g=o}h(g),h(i),p>0&&m(f&255),d&&(n.u8(d),n.bytes(u.subarray(0,d))),n.u8(0)}var n=class{buf=/* @__PURE__ */ new Uint8Array(4096);len=0;ensure(e){if(this.len+e<=this.buf.length)return;let t=this.buf.length*2;for(;t<this.len+e;)t*=2;let n=new Uint8Array(t);n.set(this.buf.subarray(0,this.len)),this.buf=n}u8(e){this.ensure(1),this.buf[this.len++]=e&255}u16(e){this.u8(e),this.u8(e>>>8)}str(e){for(let t=0;t<e.length;t++)this.u8(e.charCodeAt(t))}bytes(e){this.ensure(e.length),this.buf.set(e,this.len),this.len+=e.length}result(){return this.buf.slice(0,this.len)}};function r(e,t){let n=(e,t)=>e>>>t*8&255,r=e=>{let t=0,r=-1;for(let i=0;i<3;i++){let a=255,o=0;for(let t of e){let e=n(t,i);e<a&&(a=e),e>o&&(o=e)}o-a>r&&(r=o-a,t=i)}return{channel:t,size:r}},i=[e];for(;i.length<t;){let e=-1,t=0;if(i.forEach((n,i)=>{if(n.length<2)return;let{size:a}=r(n);a>t&&(t=a,e=i)}),e<0)break;let a=i[e],{channel:o}=r(a);a.sort((e,t)=>n(e,o)-n(t,o));let s=a.length>>1;i=[...i.slice(0,e),a.slice(0,s),a.slice(s),...i.slice(e+1)]}return i.map(e=>{let t=0,n=0,r=0;for(let i of e)t+=i&255,n+=i>>>8&255,r+=i>>>16&255;let i=e.length;return Math.round(t/i)|Math.round(n/i)<<8|Math.round(r/i)<<16})}function i(e,t){let n=0,r=1/0,i=t&255,a=t>>>8&255,o=t>>>16&255;for(let t=0;t<e.length;t++){let s=e[t],c=i-(s&255),l=a-(s>>>8&255),u=o-(s>>>16&255),d=c*c*2+l*l*4+u*u*3;d<r&&(r=d,n=t)}return n}self.onmessage=t=>{try{let{width:n,height:r,frames:i,opts:a}=t.data,o=e(n,r,i,a);self.postMessage({ok:!0,bytes:o},[o.buffer])}catch(e){self.postMessage({ok:!1,message:e instanceof Error?e.message:String(e)})}}})();", n = typeof self < "u" && self.Blob && new Blob(["(self.URL || self.webkitURL).revokeObjectURL(self.location.href);", t], { type: "text/javascript;charset=utf-8" });
function r(e) {
	let r;
	try {
		if (r = n && (self.URL || self.webkitURL).createObjectURL(n), !r) throw "";
		let t = new Worker(r, { name: e?.name });
		return t.addEventListener("error", () => {
			(self.URL || self.webkitURL).revokeObjectURL(r);
		}), t;
	} catch {
		return new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent(t), { name: e?.name });
	}
}
// src/io/gif-encode.ts
async function i(t, n, i) {
	let o = await a(t, i), { width: s, height: c } = t, l = null;
	try {
		l = new r();
	} catch {
		l = null;
	}
	if (!l) {
		i?.throwIfAborted();
		let t = e(s, c, o, { scale: n });
		return new Blob([t], { type: "image/gif" });
	}
	let u = l;
	return new Promise((r, a) => {
		let l = () => {
			u.terminate(), a(new DOMException("GIF export cancelled", "AbortError"));
		};
		if (i?.aborted) return l();
		i?.addEventListener("abort", l, { once: !0 }), u.onmessage = (e) => {
			i?.removeEventListener("abort", l), u.terminate(), e.data.ok && e.data.bytes ? r(new Blob([e.data.bytes], { type: "image/gif" })) : a(Error(e.data.message ?? "GIF export failed"));
		}, u.onerror = () => {
			i?.removeEventListener("abort", l), u.terminate();
			try {
				let i = t.frames.map((e) => ({
					data: t.composite(e.id).data,
					duration: e.duration
				}));
				r(new Blob([e(s, c, i, { scale: n })], { type: "image/gif" }));
			} catch (e) {
				a(e);
			}
		}, u.postMessage({
			width: s,
			height: c,
			frames: o,
			opts: { scale: n }
		}, o.map((e) => e.data.buffer));
	});
}
async function a(e, t) {
	let n = [], r = performance.now();
	for (let i of e.frames) t?.throwIfAborted(), n.push({
		data: e.composite(i.id).data,
		duration: i.duration
	}), performance.now() - r > 12 && (await new Promise((e) => setTimeout(e, 0)), r = performance.now());
	return t?.throwIfAborted(), n;
}
export { i as encodeDocumentGif };
