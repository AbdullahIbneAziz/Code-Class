import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { listLectures } from "@/lib/lectures/queries";
import { createServerSupabase } from "@/lib/supabase/server";
import { LectureCard, UploadLectureForm } from "./LectureForms";

export const metadata = { title: "Lectures" };

export default async function TeacherLecturesPage() {
  const lectures = await listLectures(await createServerSupabase());
  return (
    <main id="content">
      <PageHeader title="Lectures" />
      <UploadLectureForm />
      <div className="mt-8 flex flex-col gap-4">
        {lectures.length === 0 && (
          <EmptyState title="No lectures yet.">Use the form above to upload the first one.</EmptyState>
        )}
        {lectures.map((l) => (
          <LectureCard key={l.id} lecture={l} />
        ))}
      </div>
    </main>
  );
}
