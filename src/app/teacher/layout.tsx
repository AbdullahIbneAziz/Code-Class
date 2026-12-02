import { redirect } from "next/navigation";
import { Suspense } from "react";
import { NotTeacherError, requireTeacher } from "@/lib/accounts/guard";
import { AppHeader, HeaderFrame } from "@/components/AppHeader";
import { createServerSupabase } from "@/lib/supabase/server";

const links = [
  { href: "/teacher", label: "Dashboard" },
  { href: "/teacher/lectures", label: "Lectures" },
  { href: "/teacher/homework", label: "Homework" },
  { href: "/teacher/tests", label: "Tests" },
  { href: "/teacher/marking", label: "Marking" },
  { href: "/teacher/students", label: "Students" },
];

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireTeacher(await createServerSupabase());
  } catch (e) {
    if (e instanceof NotTeacherError) redirect("/");
    throw e;
  }
  return (
    <>
      <Suspense fallback={<HeaderFrame variant="teacher" links={links} />}>
        <AppHeader variant="teacher" links={links} />
      </Suspense>
      <div className="mx-auto w-full max-w-4xl flex-1 p-4 sm:p-6">{children}</div>
    </>
  );
}
