import { Suspense } from "react";
import { AppHeader, HeaderFrame } from "@/components/AppHeader";
import { Card } from "@/components/ui/Card";
import { createServerSupabase } from "@/lib/supabase/server";
import PasswordForm from "./PasswordForm";
import { breakText, muted, sectionTitle, titleDisplay } from "@/lib/ui/styles";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  const { data: p } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", auth.user?.id ?? "")
    .maybeSingle();
  return (
    <>
      <Suspense fallback={<HeaderFrame variant="account" />}>
        <AppHeader variant="account" />
      </Suspense>
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-6 sm:pt-10">
        <h1 className={titleDisplay}>My account</h1>
        <Card>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className={muted}>Username</dt>
            <dd className={`font-mono ${breakText}`}>{p?.username}</dd>
            <dt className={muted}>Name</dt>
            <dd className={`font-semibold ${breakText}`}>{p?.display_name}</dd>
          </dl>
        </Card>
        <Card tone="raised">
          <h2 className={`${sectionTitle} mb-4`}>Change password</h2>
          <PasswordForm after="stay" />
        </Card>
      </main>
    </>
  );
}
