import { PageHeader } from "@/components/ui/PageHeader";
import { listActiveStudents } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { HomeworkForm } from "../HomeworkForm";

export const metadata = { title: "New homework" };

export default async function NewHomeworkPage() {
  const students = await listActiveStudents(await createServerSupabase());
  return (
    <main id="content">
      <PageHeader title="New homework" />
      <HomeworkForm mode="create" students={students} />
    </main>
  );
}
