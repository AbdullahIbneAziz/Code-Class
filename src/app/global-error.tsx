"use client";

export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "2rem", maxWidth: "40rem", margin: "0 auto" }}>
        <title>Something went wrong</title>
        <h1>That didn&apos;t work</h1>
        <p>Something went wrong on our side. Please try again.</p>
        <button type="button" onClick={() => retry()} style={{ minHeight: 44, padding: "0 1.25rem" }}>
          Try again
        </button>{" "}
        {/* A plain link on purpose: the router may be what broke. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/">Back to home</a>
      </body>
    </html>
  );
}
