import { afterEach, describe, expect, it } from "vitest";
import { countdownView, startsInText } from "@/lib/tests/countdown";
import { testPhase } from "@/lib/tests/phase";
import { formatUkClock, testWindowLabel } from "@/lib/time/uk";

describe("testPhase", () => {
  const opens = "2026-10-24T15:00:00Z";
  const due = "2026-10-24T16:00:00Z";
  const o = Date.parse(opens);
  const d = Date.parse(due);
  it("upcoming before the start", () => expect(testPhase(opens, due, o - 1)).toBe("upcoming"));
  it("running at the start", () => expect(testPhase(opens, due, o)).toBe("running"));
  it("running just before the end", () => expect(testPhase(opens, due, d - 1)).toBe("running"));
  it("finished at the end", () => expect(testPhase(opens, due, d)).toBe("finished"));
});

describe("formatUkClock", () => {
  it("formats 12-hour UK clock", () => {
    expect(formatUkClock(new Date("2026-10-21T16:00:00Z"))).toBe("5:00 PM");
    expect(formatUkClock(new Date("2026-12-01T00:05:00Z"))).toBe("12:05 AM");
  });
});

function windowCases() {
  const w = (a: string, b: string) => testWindowLabel(new Date(a), new Date(b));
  expect(w("2026-10-24T15:00:00Z", "2026-10-24T16:00:00Z")).toBe("Sat 24 Oct, 4:00–5:00 PM");
  expect(w("2026-11-07T11:30:00Z", "2026-11-07T12:30:00Z")).toBe("Sat 7 Nov, 11:30 AM–12:30 PM");
  expect(w("2026-11-07T23:00:00Z", "2026-11-08T01:00:00Z")).toBe("Sat 7 Nov, 11:00 PM – Sun 8 Nov, 1:00 AM");
  expect(w("2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z")).toBe("Sun 25 Oct, 1:30 AM BST – 1:30 AM GMT");
}

describe("testWindowLabel", () => {
  const original = process.env.TZ;
  afterEach(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
  it("labels the window in UK time", windowCases);
  it("same output under TZ=Asia/Dhaka", () => {
    process.env.TZ = "Asia/Dhaka";
    windowCases();
  });
});

describe("countdownView", () => {
  const end = "5:00 PM";
  const msg = (tier: string) => `Less than ${tier} left. Upload now. Uploads that finish after 5:00 PM will not be accepted.`;
  it("hours format, no warning", () =>
    expect(countdownView(3_725_000, end)).toEqual({ text: "1:02:05", warning: null, ended: false }));
  it("10-minute tier boundary", () => {
    expect(countdownView(600_001, end).warning).toBeNull();
    expect(countdownView(600_000, end).warning).toBe(msg("10 minutes"));
  });
  it("5-minute and 1-minute tiers", () => {
    expect(countdownView(299_000, end).warning).toBe(msg("5 minutes"));
    expect(countdownView(60_000, end).warning).toBe(msg("1 minute"));
  });
  it("rounds seconds up", () => {
    const v = countdownView(500, end);
    expect(v.text).toBe("0:01");
    expect(v.warning).toBe(msg("1 minute"));
  });
  it("ended", () => {
    expect(countdownView(0, end)).toEqual({ text: "0:00", warning: null, ended: true });
    expect(countdownView(-5, end)).toEqual({ text: "0:00", warning: null, ended: true });
  });
});

describe("startsInText", () => {
  const DAY = 86_400_000;
  it("within the last day it is the clock", () => {
    expect(startsInText(DAY)).toBe("24:00:00");
    expect(startsInText(DAY - 1000)).toBe("23:59:59");
    expect(startsInText(90_000)).toBe("1:30");
  });
  it("over a day it is whole days, rounded down", () => {
    expect(startsInText(DAY + 1)).toBe("1 day");
    expect(startsInText(2 * DAY - 1)).toBe("1 day");
    expect(startsInText(2 * DAY)).toBe("2 days");
    expect(startsInText(7 * DAY - 1000)).toBe("6 days");
  });
});
