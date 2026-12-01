import Link from "next/link";

export function NavBar({ links }: { links: { href: string; label: string }[] }) {
  return (
    <nav aria-label="Main" className="flex flex-wrap gap-x-4 border-b border-black/10 px-4 py-0 text-sm dark:border-white/15">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className="inline-flex min-h-10 items-center underline-offset-4 hover:underline">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
