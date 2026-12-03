import { PageHeader } from "@/components/ui/PageHeader";
import { MarkingQueue } from "@/components/MarkingQueue";
import { listMarkingQueue } from "@/lib/marking/queries";
import { createServerSupabase } from "@/lib/supabase/server";

export const metadata = { title: "Marking" };

export default async function TeacherMarkingPage() {
  const client = await createServerSupabase();
  return (
    <main id="content">
      <PageHeader title="Marking" sub="Download, mark, comment. One at a time." />
      <MarkingQueue items={await listMarkingQueue(client)} />
    </main>
  );
}
