import { NavBar } from "@/components/NavBar";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NavBar
        links={[
          { href: "/", label: "Home" },
          { href: "/homework", label: "Homework" },
          { href: "/tests", label: "Class Tests" },
          { href: "/lectures", label: "Lectures" },
          { href: "/progress", label: "My Progress" },
        ]}
      />
      {children}
    </>
  );
}
