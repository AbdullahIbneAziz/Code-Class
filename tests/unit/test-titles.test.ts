import { describe, expect, it } from "vitest";
import { isTestTitle, TEST_TITLE_LIKE } from "../../scripts/lib/test-titles";

describe("sweep test-title matching", () => {
  it("only titles starting with the literal t_ are test data", () => {
    expect(isTestTitle("t_x")).toBe(true);
    expect(isTestTitle("t_")).toBe(true);
    for (const real of ["tuples practice", "two pointers", "Tt", "t", "T_x", "", null, undefined]) {
      expect(isTestTitle(real)).toBe(false);
    }
  });

  it("the LIKE pattern escapes the underscore wildcard", () => {
    expect(TEST_TITLE_LIKE).toBe("t\\_%");
    expect(TEST_TITLE_LIKE).not.toBe("t_%");
  });
});
