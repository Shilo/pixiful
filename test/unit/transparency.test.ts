import { describe, expect, it } from "vitest";
import { checkerImage } from "../../src/ui/transparency.js";

describe("checkerImage", () => {
  const svg = (image: string) => decodeURIComponent(/^url\("data:image\/svg\+xml,([^"]+)"\)$/.exec(image)![1]!);

  it("draws axis-aligned cells on the top-right diagonal, stretched to the CSS tile", () => {
    const tile = svg(checkerImage("rgb(73, 73, 79)"));
    expect(tile).toContain('viewBox="0 0 2 2"');
    expect(tile).toContain('preserveAspectRatio="none"');
    expect(tile).toContain('fill="rgb(73, 73, 79)" d="M1 0h1v1H1zM0 1h1v1H0z"');
  });

  it("keeps a host color from breaking out of the attribute or the url", () => {
    const image = checkerImage('red" onload="x()"><b>');
    expect(image.slice('url("'.length, -'")'.length)).not.toMatch(/["<>\s]/);
    expect(svg(image)).toContain('fill="red onload=x()b"');
  });
});
