// src/errors.ts
var e = class extends Error {
	name = "ImageLoadError";
}, t = class extends Error {
	name = "ProjectFormatError";
}, n = class extends RangeError {
	name = "MemoryBudgetError";
}, r = class extends Error {
	name = "EditRefusedError";
};
export { t as i, e as n, n as r, r as t };
