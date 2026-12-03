// Build-time minification of the editor's CSS, which ships as a `/* css */ \`...\`` template literal.
// Only comments and whitespace are removed: no rule, value, prefix or selector changes, so the
// result renders exactly like the source. Quoted strings are copied untouched.

/** Removes comments and redundant whitespace from CSS, leaving strings intact. */
export function minifyCss(css) {
  let out = "";
  let i = 0;
  let space = false;
  const emit = (s) => {
    // A pending space survives only between two characters that would otherwise merge.
    if (space && out && !/[{};,>:(]$/.test(out) && !/^[{};,>)!]/.test(s)) out += " ";
    space = false;
    out += s;
  };
  while (i < css.length) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 2;
      space = true;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      emit(css.slice(i, j + 1));
      i = j + 1;
    } else if (/\s/.test(c)) {
      space = true;
      i++;
    } else {
      if (c === ":" && space && /[^\s{};,]$/.test(out)) {
        // Keep "a :hover" (descendant + pseudo-class) apart from "a:hover".
        emit(c);
      } else if (/[{};,>]/.test(c)) {
        space = false;
        if (c === "}" && out.endsWith(";")) out = out.slice(0, -1); // the last declaration needs no semicolon
        out += c;
      } else emit(c);
      i++;
    }
  }
  return out.trim();
}

/** Vite plugin: minifies every `/* css *\/` template literal without interpolations in src/. */
export function minifyCssLiterals() {
  return {
    name: "pixiful-minify-css",
    apply: "build",
    enforce: "pre", // before the TypeScript transform drops the /* css */ marker
    transform(code, id) {
      if (!/[\\/]src[\\/].+\.ts$/.test(id) || !code.includes("/* css */ `")) return null;
      const out = code.replace(/\/\* css \*\/ `([^`]*)`/g, (match, css) =>
        css.includes("${") ? match : JSON.stringify(minifyCss(css)));
      return out === code ? null : { code: out, map: null };
    },
  };
}
