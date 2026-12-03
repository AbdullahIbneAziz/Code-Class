import { PageHeader } from "@/components/ui/PageHeader";
import { listActiveStudents } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { TestForm } from "../TestForm";

export const metadata = { title: "New class test" };

export default async function NewTestPage() {
  const students = await listActiveStudents(await createServerSupabase());
  return (
    <main id="content">
      <PageHeader title="New class test" />
      <TestForm mode="create" students={students} />
    </main>
  );
}
