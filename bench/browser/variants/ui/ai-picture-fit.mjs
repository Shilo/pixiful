export const meta = { description: "Fit decoded picture pixels for a Generate attachment" };

export async function setup(params, ctx) {
  const url = new URL(import.meta.url).searchParams.get("chunk");
  const { fitPicture } = await import(url);
  const width = 3072, height = 1536;
  const blocky = params.pattern !== "photo";
  const step = width / 512;
  const data = new Uint8ClampedArray(width * height * 4);
  const words = new Uint32Array(data.buffer);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
    const alt = blocky ? (Math.floor(x / step) + Math.floor(y / step)) & 1 : (x + y) & 1;
    words[i] = alt ? 0xffc86428 : 0x80140a00;
  }
  Object.assign(ctx.state, { fitPicture, input: { width, height, data }, blocky });
}

export async function run(n, ctx) {
  const { fitPicture, input, blocky } = ctx.state;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    const result = fitPicture(input);
    samples.push(performance.now() - start);
    const words = new Uint32Array(result.data.buffer, result.data.byteOffset, result.data.byteLength / 4);
    if (result.width !== 512 || result.height !== 256 ||
        (blocky ? words[0] !== 0x80140a00 || words[1] !== 0xffc86428 :
          words[0] !== 0xc08c461b || words[1] !== 0xc08c461b)) {
      throw new Error("Wrong fitted attachment pixels");
    }
  }
  return { samples };
}
