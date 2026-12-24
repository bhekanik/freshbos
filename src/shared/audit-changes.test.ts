import { describe, expect, it } from "vite-plus/test";
import { auditChangeValues, describeAuditChange } from "./audit-changes";

const FIELD = "lines.1.description";
const LONG = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");

describe("a change to a long text", () => {
  it("shows the part that changed, wherever it is, not the whole text twice", () => {
    const { from, to, shortened } = auditChangeValues({
      field: FIELD,
      from: LONG,
      to: LONG.replace("word50", "WORD FIFTY"),
    });
    expect(shortened).toBe(true);
    // Whole words around it.
    expect(from).toBe('"…word47 word48 word49 word50 word51 word52 word53…"');
    expect(to).toBe('"…word47 word48 word49 WORD FIFTY word51 word52 word53…"');
  });

  it("shows text added at the end of long notes", () => {
    const line = describeAuditChange({ field: "notes", from: LONG, to: `${LONG} Net 30.` });
    expect(line).toMatch(/^Notes: "….*word59" → "….*word59 Net 30\."$/);
  });

  it("shows the start of each text when they have nothing in common", () => {
    const { from, to } = auditChangeValues({ field: FIELD, from: LONG, to: "x".repeat(5000) });
    expect(from).toMatch(/^"word0 word1 .*…"$/);
    expect(to.length).toBeLessThan(130);
  });

  it("never cuts an emoji in half", () => {
    const robots = "🤖".repeat(200);
    for (const to of [`${robots}!`, `!${robots}`, robots.slice(2), null]) {
      const line = describeAuditChange({ field: FIELD, from: robots, to });
      // A lone half can't be encoded.
      expect(() => encodeURIComponent(line)).not.toThrow();
    }
  });

  it("leaves short values as they were", () => {
    expect(describeAuditChange({ field: FIELD, from: "Logo", to: "Logo and icons" })).toBe(
      "Line 1 · Description: Logo → Logo and icons",
    );
  });
});
