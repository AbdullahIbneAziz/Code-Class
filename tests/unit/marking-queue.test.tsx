import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkingQueue } from "@/components/MarkingQueue";

describe("MarkingQueue", () => {
  it("shows the friendly empty state, not a bare line, when nothing is waiting", () => {
    const out = renderToStaticMarkup(<MarkingQueue items={[]} />);
    expect(out).toContain("Nothing to mark. Nice.");
    expect(out).toContain("border-dashed");
    expect(out).not.toContain("<ul");
  });
});
