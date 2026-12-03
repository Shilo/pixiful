import { expect, test } from "vitest";
import { minifyCss } from "../../scripts/minify-css.mjs";

test("removes comments and whitespace but keeps every rule", () => {
  expect(minifyCss(`/* head */\n:host {\n  color: red; /* note */\n  margin: 0 auto;\n}\n.a > .b , .c   .d { x: 1 }`))
    .toBe(":host{color:red;margin:0 auto}.a>.b,.c .d{x:1}");
});

test("keeps the spaces that carry meaning", () => {
  expect(minifyCss("@media (hover: hover) and (pointer: fine) { a :hover { w: calc(1px + 2px) !important; } }"))
    .toBe("@media (hover:hover) and (pointer:fine){a :hover{w:calc(1px + 2px)!important}}");
});

test("copies quoted strings untouched, even with comment or brace characters inside", () => {
  expect(minifyCss(`a::before { content: "  /* x */ {;}  "; font-family: 'SF  Pro', sans-serif; }`))
    .toBe(`a::before{content:"  /* x */ {;}  ";font-family:'SF  Pro',sans-serif}`);
});
