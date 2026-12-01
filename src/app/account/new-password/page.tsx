import PasswordForm from "../PasswordForm";
import { muted } from "@/lib/ui/styles";

export default function NewPasswordPage() {
  return (
    <main className="mx-auto w-full max-w-md p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Choose your new password</h1>
      <p className={`mt-2 mb-6 ${muted}`}>
        This is a temporary password from your teacher. Please choose your own.
      </p>
      <PasswordForm after="home" />
    </main>
  );
}
