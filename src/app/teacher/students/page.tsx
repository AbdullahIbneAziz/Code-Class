import { connection } from "next/server";
import { UkTime } from "@/components/UkTime";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusTag } from "@/components/ui/StatusTag";
import { isDueForDeletion } from "@/lib/accounts/retention";
import { createServerSupabase } from "@/lib/supabase/server";
import { AddStudentForm, DeletedNotice, RowActions } from "./StudentForms";
import { breakText, muted } from "@/lib/ui/styles";

const UK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  dateStyle: "medium",
  timeStyle: "short",
});

export const metadata = { title: "Students" };

export default async function StudentsPage() {
  const supabase = await createServerSupabase();
  await connection();
  const nowMs = new Date().getTime();
  const { data: students } = await supabase
    .from("profiles")
    .select("id, username, display_name, is_active, last_seen_at, deactivated_at, must_change_password")
    .eq("role", "student")
    .order("username");

  return (
    <main id="content">
      <PageHeader title="Students" sub="Only you make accounts. Each family shares one login." />
      <AddStudentForm />
      <DeletedNotice />
      <div className="mt-8 flex flex-col gap-4">
        {(students ?? []).length === 0 ? (
          <EmptyState title="No students yet. Add the first one above." />
        ) : (
          (students ?? []).map((s) => {
            const due = !s.is_active && isDueForDeletion(s.deactivated_at, nowMs);
            return (
              <Card key={s.id} as="article" aria-label={`${s.display_name ?? ""} ${s.username ?? ""}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <Avatar id={s.id} name={s.display_name ?? s.username ?? "?"} />
                  <div className="min-w-[10rem] flex-1">
                    <p className={`font-display text-lg font-bold ${breakText}`}>{s.display_name}</p>
                    <p className={`font-mono text-sm ${muted} ${breakText}`}>{s.username}</p>
                  </div>
                  <div className="flex basis-full flex-wrap gap-2 sm:basis-auto">
                    {!s.is_active ? (
                      <StatusTag kind="neutral">DEACTIVATED</StatusTag>
                    ) : s.must_change_password ? (
                      <StatusTag kind="info">NEW · MUST SET PASSWORD</StatusTag>
                    ) : (
                      <StatusTag kind="ok">ACTIVE</StatusTag>
                    )}
                    {due && <StatusTag kind="danger">DUE FOR DELETION</StatusTag>}
                  </div>
                </div>
                <p className={`mt-2 text-sm ${muted}`}>
                  Last login: {s.last_seen_at ? UK.format(new Date(s.last_seen_at)) : "Never"}
                  {!s.is_active && s.deactivated_at ? (
                    <>
                      {" · Deactivated on "}
                      <UkTime at={s.deactivated_at} />
                    </>
                  ) : null}
                </p>
                <div className="mt-3">
                  <RowActions
                    id={s.id}
                    username={s.username ?? ""}
                    displayName={s.display_name ?? ""}
                    active={s.is_active}
                  />
                </div>
              </Card>
            );
          })
        )}
      </div>
    </main>
  );
}
