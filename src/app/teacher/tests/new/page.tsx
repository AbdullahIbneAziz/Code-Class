import { PageHeader } from "@/components/ui/PageHeader";
import { listActiveStudents } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { TestForm } from "../TestForm";

export default async function NewTestPage() {
  const students = await listActiveStudents(await createServerSupabase());
  return (
    <main>
      <PageHeader title="New class test" />
      <TestForm mode="create" students={students} />
    </main>
  );
}
