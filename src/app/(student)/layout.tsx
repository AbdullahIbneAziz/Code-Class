import { Suspense } from "react";
import { AppHeader, HeaderFrame } from "@/components/AppHeader";
import { SkipLink } from "@/components/SkipLink";

const links = [
  { href: "/", label: "Home" },
  { href: "/homework", label: "Homework" },
  { href: "/tests", label: "Class tests" },
  { href: "/lectures", label: "Lectures" },
  { href: "/progress", label: "My progress" },
];

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SkipLink />
      <Suspense fallback={<HeaderFrame variant="student" links={links} />}>
        <AppHeader variant="student" links={links} />
      </Suspense>
      {/* The skip link's one target: pages kept alive by Activity stay in the DOM, so it can't be on each page. */}
      <div id="content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </div>
    </>
  );
}
