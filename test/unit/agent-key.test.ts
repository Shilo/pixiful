import { describe, expect, it } from "vitest";
import { resolveAgentKey } from "../live/agent-key.js";

const resolveWith = (source: string, env: NodeJS.ProcessEnv = {}) => resolveAgentKey(source, env);

describe("resolveAgentKey (shared with PixelDoll and pixellab-gallery)", () => {
  it("reads only PIXELLAB_API_KEY_AGENT_DEV", () => {
    expect(resolveWith("PIXELLAB_API_KEY_AGENT_DEV=lit-123\n")).toBe("lit-123");
    expect(resolveWith("PIXELLAB_SECRET=x\nPIXELLAB_API_KEY=y\n")).toBe("");
    expect(resolveWith("")).toBe("");
  });

  it("handles comments, quotes and whitespace through Node's parser", () => {
    expect(resolveWith('# agent key\nPIXELLAB_API_KEY_AGENT_DEV = "  q-1  "\n')).toBe("q-1");
  });

  it("expands one whole-value reference from the inherited environment", () => {
    expect(resolveWith("PIXELLAB_API_KEY_AGENT_DEV=${PIXELLAB_SECRET}", { PIXELLAB_SECRET: " s-9 " })).toBe("s-9");
    expect(resolveWith("PIXELLAB_API_KEY_AGENT_DEV=${OTHER_NAME}", { OTHER_NAME: "o-2" })).toBe("o-2");
  });

  it("fails on a malformed reference or a missing or blank target, never returning the reference", () => {
    for (const v of ["${PIXELLAB_SECRET", "${A}${B}", "${1BAD}", "${A:-b}", "${A} x"])
      expect(() => resolveWith(`PIXELLAB_API_KEY_AGENT_DEV=${v}`, { A: "a", B: "b" })).toThrow("must use ${VARIABLE_NAME}");
    expect(() => resolveWith("PIXELLAB_API_KEY_AGENT_DEV=${MISSING}")).toThrow("missing or blank");
    expect(() => resolveWith("PIXELLAB_API_KEY_AGENT_DEV=${BLANK}", { BLANK: "  " })).toThrow("missing or blank");
    // Inherited properties never count as a defined variable.
    expect(() => resolveWith("PIXELLAB_API_KEY_AGENT_DEV=${toString}")).toThrow("missing or blank");
  });

  it("keeps a value that only contains $ as a literal", () => {
    expect(resolveWith("PIXELLAB_API_KEY_AGENT_DEV=ab$cd")).toBe("ab$cd");
  });
});
