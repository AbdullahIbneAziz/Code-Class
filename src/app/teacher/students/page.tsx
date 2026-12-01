import { connection } from "next/server";
import { UkTime } from "@/components/UkTime";
import { isDueForDeletion } from "@/lib/accounts/retention";
import { createServerSupabase } from "@/lib/supabase/server";
import { AddStudentForm, DeletedNotice, RowActions } from "./StudentForms";
import { breakText, chipDanger, mutedFaint } from "@/lib/ui/styles";

const rowClass =
  "mt-3 block rounded border border-black/15 p-3 align-top dark:border-white/20 " +
  "sm:mt-0 sm:table-row sm:rounded-none sm:border-x-0 sm:border-t-0 sm:border-black/10 sm:p-0 sm:dark:border-white/15";
const cellBase = "block py-0.5 sm:table-cell";
/** Cell padding: tight on the card; plain cells have none from sm up, the first and the actions cell keep py-2. */
const cellClass = `${cellBase} sm:py-0`;
const cellRoomy = `${cellBase} sm:py-2`;

/** The column name, shown in front of a value on the stacked (phone) layout only. */
function Label({ children }: { children: string }) {
  return <span className={`mr-1 text-xs ${mutedFaint} sm:hidden`}>{children}:</span>;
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
      <table role="table" className="mt-8 block w-full text-left text-sm sm:table">
        <thead role="rowgroup" className="hidden sm:table-header-group">
          <tr role="row" className="border-b border-black/10 dark:border-white/15">
            <th role="columnheader" className="py-2">Username</th>
            <th role="columnheader">Display name</th>
            <th role="columnheader">Active</th>
            <th role="columnheader">Last login</th>
            <th role="columnheader">Deactivated on</th>
            <th role="columnheader">Actions</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="block sm:table-row-group">
          {(students ?? []).map((s) => (
            <tr key={s.id} role="row" className={rowClass}>
              <td role="cell" className={`${cellRoomy} ${breakText}`}>
                <Label>Username</Label>
                {s.username}
              </td>
              <td role="cell" className={`${cellClass} ${breakText}`}>
                <Label>Display name</Label>
                {s.display_name}
              </td>
              <td role="cell" className={cellClass}>
                <Label>Active</Label>
                {s.is_active ? "Yes" : "No"}
              </td>
              <td role="cell" className={cellClass}>
                <Label>Last login</Label>
                {s.last_seen_at ? UK.format(new Date(s.last_seen_at)) : "Never"}
              </td>
              <td role="cell" className={cellClass}>
                <Label>Deactivated on</Label>
                {!s.is_active && s.deactivated_at ? <UkTime at={s.deactivated_at} /> : "—"}
                {!s.is_active && isDueForDeletion(s.deactivated_at, nowMs) && (
                  <span className={`ml-2 ${chipDanger}`}>
                    Due for deletion
                  </span>
                )}
              </td>
              <td role="cell" className={`${cellRoomy} mt-1 sm:mt-0`}>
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
