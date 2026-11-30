import { describe, expect, it } from "vitest";
import indexHtml from "../../index.html?raw";

describe("site brand asset", () => {
  it("uses the selected headphones woman icon as the browser favicon", () => {
    expect(indexHtml).toContain('rel="icon"');
    expect(indexHtml).toContain('type="image/png"');
    expect(indexHtml).toContain('sizes="192x192"');
    expect(indexHtml).toContain('href="/brand/creator-workshop-headphones-woman-selected-icon-192.png"');
    expect(indexHtml).not.toContain('href="/favicon.svg"');
  });
});
