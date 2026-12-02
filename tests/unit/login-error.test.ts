import { describe, expect, it } from "vitest";
import { loginErrorMessage } from "@/lib/auth/login-error";

describe("loginErrorMessage", () => {
  it("keeps the credentials line for invalid credentials", () => {
    expect(loginErrorMessage({ status: 400, code: "invalid_credentials" })).toBe("Username or password is incorrect");
    expect(loginErrorMessage({ code: "invalid_credentials" })).toBe("Username or password is incorrect");
  });
  it("tells the user to wait on a rate limit", () => {
    expect(loginErrorMessage({ status: 429 })).toBe("Too many attempts. Wait a minute and try again.");
    expect(loginErrorMessage({ code: "over_request_rate_limit" })).toBe("Too many attempts. Wait a minute and try again.");
  });
  it("says the site cannot be reached for anything else", () => {
    expect(loginErrorMessage({ status: 503 })).toMatch(/can't reach the class site/);
    expect(loginErrorMessage({})).toMatch(/can't reach the class site/);
    expect(loginErrorMessage(null)).toMatch(/can't reach the class site/);
  });
});
