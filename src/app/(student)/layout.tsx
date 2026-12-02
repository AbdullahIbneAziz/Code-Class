import { Suspense } from "react";
import { AppHeader, HeaderFrame } from "@/components/AppHeader";

const links = [
  { href: "/", label: "Home" },
  { href: "/homework", label: "Homework" },
  { href: "/tests", label: "Class Tests" },
  { href: "/lectures", label: "Lectures" },
  { href: "/progress", label: "My Progress" },
];

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<HeaderFrame variant="student" links={links} />}>
        <AppHeader variant="student" links={links} />
      </Suspense>
      {children}
    </>
  );
}
