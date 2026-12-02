import Link from "next/link";
import { connection } from "next/server";
import { Logo } from "@/components/ui/Logo";
import { UkBdClock } from "@/components/ui/UkBdClock";
import { NavBar } from "@/components/NavBar";
import { SignOut, UserMenu } from "@/components/UserMenu";
import { createServerSupabase } from "@/lib/supabase/server";

type Variant = "teacher" | "student" | "account";
type NavLink = { href: string; label: string };

/** The header chrome without any user data: also the Suspense fallback while the user loads. */
export function HeaderFrame({ variant, links = [], right }: { variant: Variant; links?: NavLink[]; right?: React.ReactNode }) {
  const teacher = variant === "teacher";
  return (
    <header className={`border-b-2 border-outline px-4 py-2 ${teacher ? "bg-on-fill text-white" : "bg-surface text-ink"}`}>
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-1">
        <Link href={teacher ? "/teacher" : "/"} className="inline-flex min-h-11 items-center gap-2">
          <Logo onDark={teacher} />
          {teacher && (
            <span className="hidden rounded-md bg-lilac px-2 py-0.5 font-mono text-xs font-bold text-on-fill sm:inline">TEACHER</span>
          )}
        </Link>
        {links.length > 0 && (
          <div className="order-last min-w-0 basis-full md:order-none md:flex-1 md:basis-auto">
            <NavBar links={links} onDark={teacher} />
          </div>
        )}
        <div className="ml-auto flex items-center gap-3">
          {teacher && <UkBdClock />}
          {right}
        </div>
      </div>
    </header>
  );
}

/** Server component: loads the signed-in user (like the old UserBar) and renders the role's header. Wrap in Suspense. */
export async function AppHeader({ variant, links }: { variant: Variant; links?: NavLink[] }) {
  await connection();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;

  if (variant === "account") {
    const { data: isTeacher } = await supabase.rpc("is_teacher");
    return (
      <HeaderFrame
        variant="account"
        right={
          <div className="flex items-center gap-2">
            <Link
              href={isTeacher === true ? "/teacher" : "/"}
              className="inline-flex min-h-11 items-center px-2 font-display text-sm font-bold text-link underline underline-offset-4"
            >
              Back
            </Link>
            <SignOut />
          </div>
        }
      />
    );
  }
  const { data: p } = await supabase.from("profiles").select("display_name").eq("id", data.user.id).maybeSingle();
  return <HeaderFrame variant={variant} links={links} right={<UserMenu id={data.user.id} name={p?.display_name ?? ""} />} />;
}
