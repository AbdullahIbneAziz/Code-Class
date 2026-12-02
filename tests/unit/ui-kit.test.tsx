import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar } from "@/components/ui/Avatar";
import { Button, LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Logo } from "@/components/ui/Logo";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatTile } from "@/components/ui/StatTile";
import { StatusTag } from "@/components/ui/StatusTag";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (s: string) => s.replace(/<[^>]*>/g, "");

describe("UI kit", () => {
  it("PageHeader renders one h1 with title then the highlight", () => {
    const out = html(<PageHeader title="Evening, Miraz." highlight="3 to mark." eyebrow="Teacher" />);
    expect(out.match(/<h1/g)).toHaveLength(1);
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(out)![1];
    expect(text(h1)).toBe("Evening, Miraz. 3 to mark.");
    expect(h1).toContain("bg-sun");
  });
  it("PageHeader without highlight is just the title", () => {
    expect(text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html(<PageHeader title="Lectures" />))![1])).toBe("Lectures");
  });
  it("PageHeader sub renders a muted line under the h1, and nothing without it", () => {
    const out = html(<PageHeader title="Students" sub="Only you make accounts." />);
    expect(out).toContain("</h1><p class=\"mt-1 text-muted\">Only you make accounts.</p>");
    expect(html(<PageHeader title="Students" />)).not.toContain("text-muted");
  });
  it("StatusTag late has the text and the hatch; open is dashed", () => {
    const late = html(<StatusTag kind="late">Late</StatusTag>);
    expect(late).toContain("Late");
    expect(late).toContain("cc-hatch");
    expect(html(<StatusTag kind="open">Not yet</StatusTag>)).toContain("border-dashed");
  });
  it("Field shows the error with role=alert, and none without", () => {
    const bad = html(<Field id="x" label="Name" error="Too short"><input id="x" /></Field>);
    expect(bad).toContain('role="alert"');
    expect(bad).toContain("Too short");
    expect(bad).toContain('for="x"');
    expect(html(<Field id="x" label="Name"><input id="x" /></Field>)).not.toContain("alert");
  });
  it("Field links hint and error to its control and marks it invalid", () => {
    const bad = html(<Field id="x" label="Name" hint="Help" error="Too short"><input id="x" /></Field>);
    expect(bad).toContain('aria-describedby="x-hint x-error"');
    expect(bad).toContain('aria-invalid="true"');
    expect(bad).toContain('id="x-error"');
    const ok = html(<Field id="x" label="Name"><input id="x" /></Field>);
    expect(ok).not.toContain("aria-describedby");
    expect(ok).not.toContain("aria-invalid");
    const ext = html(<Field id="x" label="Name" errorId="e" invalid><input id="x" /></Field>);
    expect(ext).toContain('aria-describedby="e"');
    expect(ext).toContain('aria-invalid="true"');
  });
  it("Button defaults to type=button unless type is given", () => {
    expect(html(<Button>Go</Button>)).toContain('type="button"');
    expect(html(<Button type="submit">Go</Button>)).toContain('type="submit"');
  });
  it("LinkButton renders an anchor with href", () => {
    expect(html(<LinkButton href="/teacher">Go</LinkButton>)).toMatch(/<a [^>]*href="\/teacher"/);
  });
  it("Avatar is aria-hidden and shows the initial", () => {
    const out = html(<Avatar id="abc" name="t_sam" />);
    expect(out).toContain('aria-hidden="true"');
    expect(text(out)).toBe("T");
  });
  it("Logo hides the tile but keeps the wordmark", () => {
    const out = html(<Logo />);
    expect(out).toContain('aria-hidden="true"');
    expect(text(out.replace(/<span[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/, ""))).toBe("codeclass");
  });
  it("Notice uses its role and shows title and body", () => {
    const out = html(<Notice tone="error" title="Oops" role="alert">Bad</Notice>);
    expect(out).toContain('role="alert"');
    expect(text(out)).toContain("Oops");
    expect(text(out)).toContain("Bad");
  });
  it("StatTile links when href given; Card honours as; EmptyState shows title", () => {
    expect(html(<StatTile label="To mark" value={3} href="/teacher/marking" />)).toContain('href="/teacher/marking"');
    expect(html(<StatTile label="To mark" value={3} />)).not.toContain("<a");
    expect(html(<Card as="li">x</Card>)).toMatch(/^<li/);
    expect(html(<EmptyState title="Nothing yet">Come back later</EmptyState>)).toContain("Nothing yet");
  });
});
