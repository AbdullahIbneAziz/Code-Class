import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";

/** Account link (the user's initial plus the word "Account") and the sign-out form. */
export function UserMenu({ id, name, onDark = false }: { id: string; name: string; onDark?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Link
        href="/account"
        aria-label="My account"
        title={name}
        className={`inline-flex min-h-11 items-center gap-2 rounded-full border-2 py-0.5 pr-3 pl-1 font-display text-sm font-bold ${
          onDark ? "border-white/70 text-white hover:bg-white/15" : "border-outline text-ink hover:bg-sun-soft"
        }`}
      >
        <Avatar id={id} name={name} size="sm" />
        <span aria-hidden="true">Account</span>
      </Link>
      <SignOut />
    </div>
  );
}

export function SignOut() {
  return (
    <form action="/auth/signout" method="post">
      <Button type="submit" variant="secondary" size="sm">
        Sign out
      </Button>
    </form>
  );
}
