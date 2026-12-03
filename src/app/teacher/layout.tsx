import { redirect } from "next/navigation";
import { Suspense } from "react";
import { NotTeacherError, requireTeacher } from "@/lib/accounts/guard";
import { AppHeader, HeaderFrame } from "@/components/AppHeader";
import { SkipLink } from "@/components/SkipLink";
import { pageWrap } from "@/lib/ui/styles";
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
      <SkipLink />
      <Suspense fallback={<HeaderFrame variant="teacher" links={links} />}>
        <AppHeader variant="teacher" links={links} />
      </Suspense>
      {/* The skip link's one target: pages kept alive by Activity stay in the DOM, so it can't be on each page. */}
      <div id="content" tabIndex={-1} className={`${pageWrap} flex-1 outline-none`}>
        {children}
      </div>
    </>
  );
}
