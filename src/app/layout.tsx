import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bricolage_Grotesque, Figtree, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { createServerSupabase } from "@/lib/supabase/server";
import { buttonBase, linkButton, muted } from "@/lib/ui/styles";

const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["700", "800"], display: "swap" });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "600", "700"], display: "swap" });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
};

export const metadata: Metadata = {
  title: "CodeClass",
  description: "Homework and tests for our coding class.",
};

async function UserBar() {
  await connection();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: p } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", data.user.id)
    .maybeSingle();
  return (
    <form action="/auth/signout" method="post" className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm">
      <span className={`${muted} min-w-0 max-w-full truncate`}>{p?.display_name}</span>
      <Link href="/account" className={linkButton}>My account</Link>
      <button
        type="submit"
        className={buttonBase}
      >
        Sign out
      </button>
    </form>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${figtree.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-black/10 px-4 py-3 dark:border-white/15">
          <span className="shrink-0 font-semibold">CodeClass</span>
          <Suspense fallback={null}>
            <UserBar />
          </Suspense>
        </header>
        <div className="flex flex-1 flex-col"><Suspense fallback={null}>{children}</Suspense></div>
      </body>
    </html>
  );
}
