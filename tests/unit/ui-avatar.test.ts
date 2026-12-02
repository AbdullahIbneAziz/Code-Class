import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { avatarColor, initialOf } from "@/lib/ui/avatar";

describe("avatarColor", () => {
  it("is stable for the same id", () => {
    const id = randomUUID();
    expect(avatarColor(id)).toBe(avatarColor(id));
  });
  it("spreads 100 random UUIDs over all four colours", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) seen.add(avatarColor(randomUUID()));
    expect([...seen].sort()).toEqual(["lilac", "mint", "mist", "sun"]);
  });
});

describe("initialOf", () => {
  it("uppercases the first letter", () => {
    expect(initialOf("t_sam")).toBe("T");
    expect(initialOf("  sam")).toBe("S");
  });
  it("gives ? for empty", () => {
    expect(initialOf("")).toBe("?");
    expect(initialOf("   ")).toBe("?");
  });
});
