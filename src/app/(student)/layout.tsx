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
      {children}
    </>
  );
}
