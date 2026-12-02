"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const exactOnly = new Set(["/", "/teacher"]);

function isActive(pathname: string, href: string) {
  if (exactOnly.has(href)) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Pill navigation; the current section carries aria-current="page". Scrolls sideways inside its own strip on a phone. */
export function NavBar({ links, onDark = false }: { links: { href: string; label: string }[]; onDark?: boolean }) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [pathname]);
  const pill = onDark
    ? "text-white hover:bg-white/15 aria-[current=page]:bg-white aria-[current=page]:text-on-fill"
    : "text-ink hover:bg-sun-soft aria-[current=page]:border-outline aria-[current=page]:bg-sun aria-[current=page]:text-on-fill";
  return (
    <nav ref={nav} aria-label="Main" className="-mx-2 flex min-w-0 gap-1 overflow-x-auto p-2">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={isActive(pathname, l.href) ? "page" : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center rounded-full border-2 border-transparent px-4 font-display text-sm font-bold whitespace-nowrap ${pill}`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
