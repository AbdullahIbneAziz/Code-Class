import { Suspense } from "react";
import { AppHeader, HeaderFrame } from "@/components/AppHeader";
import { Card } from "@/components/ui/Card";
import PasswordForm from "../PasswordForm";
import { muted, titleDisplay } from "@/lib/ui/styles";

export const metadata = { title: "Choose a new password" };

export default function NewPasswordPage() {
  return (
    <>
      <Suspense fallback={<HeaderFrame variant="account" />}>
        <AppHeader variant="account" back={false} />
      </Suspense>
      <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-6 sm:pt-10">
        <div>
          <h1 className={titleDisplay}>Make it yours</h1>
          <p className={`mt-3 text-lg ${muted}`}>
            You&apos;re using a temporary password from your teacher. Choose your own before you start.
          </p>
        </div>
        <Card tone="raised">
          <PasswordForm after="home" />
        </Card>
      </main>
    </>
  );
}
