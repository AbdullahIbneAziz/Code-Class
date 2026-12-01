import { listActiveStudents } from "@/lib/homework/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { TestForm } from "../TestForm";

export default async function NewTestPage() {
  const students = await listActiveStudents(await createServerSupabase());
  return (
    <main>
      <h1 className="text-2xl font-semibold">New class test</h1>
      <TestForm mode="create" students={students} />
    </main>
  );
}
