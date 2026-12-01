import { connection } from "next/server";
import { UkTime } from "@/components/UkTime";
import { isDueForDeletion } from "@/lib/accounts/retention";
import { createServerSupabase } from "@/lib/supabase/server";
import { AddStudentForm, DeletedNotice, RowActions } from "./StudentForms";
import { breakText, chipDanger } from "@/lib/ui/styles";

const rowClass =
  "mt-3 block rounded border border-black/15 p-3 align-top dark:border-white/20 " +
  "sm:mt-0 sm:table-row sm:rounded-none sm:border-x-0 sm:border-t-0 sm:border-black/10 sm:p-0 sm:dark:border-white/15";
const cellClass = "block py-0.5 sm:table-cell sm:py-0";

/** The column name, shown in front of a value on the stacked (phone) layout only. */
function Label({ children }: { children: string }) {
  return <span className="mr-1 text-xs text-black/60 sm:hidden dark:text-white/60">{children}:</span>;
}

const UK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  dateStyle: "medium",
  timeStyle: "short",
});

export default async function StudentsPage() {
  const supabase = await createServerSupabase();
  await connection();
  const nowMs = new Date().getTime();
  const { data: students } = await supabase
    .from("profiles")
    .select("id, username, display_name, is_active, last_seen_at, deactivated_at")
    .eq("role", "student")
    .order("username");

  return (
    <main>
      <h1 className="text-2xl font-semibold">Students</h1>
      <AddStudentForm />
      <DeletedNotice />
      {/* One markup for both layouts: stacked cards below sm (each value shows its label), a table from sm up. */}
      <table className="mt-8 block w-full text-left text-sm sm:table">
        <thead className="hidden sm:table-header-group">
          <tr className="border-b border-black/10 dark:border-white/15">
            <th className="py-2">Username</th>
            <th>Display name</th>
            <th>Active</th>
            <th>Last login</th>
            <th>Deactivated on</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody className="block sm:table-row-group">
          {(students ?? []).map((s) => (
            <tr key={s.id} className={rowClass}>
              <td className={`${cellClass} sm:py-2 ${breakText}`}>
                <Label>Username</Label>
                {s.username}
              </td>
              <td className={`${cellClass} ${breakText}`}>
                <Label>Display name</Label>
                {s.display_name}
              </td>
              <td className={cellClass}>
                <Label>Active</Label>
                {s.is_active ? "Yes" : "No"}
              </td>
              <td className={cellClass}>
                <Label>Last login</Label>
                {s.last_seen_at ? UK.format(new Date(s.last_seen_at)) : "Never"}
              </td>
              <td className={cellClass}>
                <Label>Deactivated on</Label>
                {!s.is_active && s.deactivated_at ? <UkTime at={s.deactivated_at} /> : "—"}
                {!s.is_active && isDueForDeletion(s.deactivated_at, nowMs) && (
                  <span className={`ml-2 ${chipDanger}`}>
                    Due for deletion
                  </span>
                )}
              </td>
              <td className={`${cellClass} mt-1 sm:mt-0 sm:py-2`}>
                <RowActions
                  id={s.id}
                  username={s.username ?? ""}
                  displayName={s.display_name ?? ""}
                  active={s.is_active}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
