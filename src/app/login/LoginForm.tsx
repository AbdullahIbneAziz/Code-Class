"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { usernameToEmail } from "@/lib/auth/username";
import { loginErrorMessage } from "@/lib/auth/login-error";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { inputFieldClass } from "@/lib/ui/styles";

export default function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await createBrowserSupabase().auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    });
    if (err) {
      setError(loginErrorMessage(err));
      setBusy(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  const input = `${inputFieldClass} mt-0 min-h-14 text-lg`;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      {error && (
        <Notice tone="error" role="alert">
          <span className="font-bold">{error}</span>
        </Notice>
      )}
      <Field id="username" label="Username">
        <input
          id="username"
          name="username"
          className={`${input} font-mono`}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          required
        />
      </Field>
      <Field id="password" label="Password">
        <input
          id="password"
          name="password"
          type="password"
          className={input}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </Field>
      <Button type="submit" disabled={busy} className="min-h-14 text-xl">
        Log in
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="ml-2.5">
          <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Button>
    </form>
  );
}
