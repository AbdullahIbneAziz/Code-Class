import { describe, expect, it } from "vitest";
import { uploadErrorStatus } from "@/lib/files/upload";

describe("uploadErrorStatus", () => {
  it("reads status", () => expect(uploadErrorStatus({ status: 403 })).toBe(403));
  it("reads statusCode as a numeric string", () => expect(uploadErrorStatus({ statusCode: "400" })).toBe(400));
  it("prefers status over statusCode", () =>
    expect(uploadErrorStatus({ status: 413, statusCode: "400" })).toBe(413));
  it.each([{}, null, "x", { status: "abc" }])("gives undefined for %j", (e) =>
    expect(uploadErrorStatus(e)).toBeUndefined());
});
