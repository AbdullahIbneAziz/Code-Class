import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";

/** Account button (the user's initial) and the sign-out form. */
export function UserMenu({ id, name }: { id: string; name: string }) {
  return (
    <div className="flex items-center gap-2">
      <Link
        href="/account"
        aria-label="My account"
        title={name}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full"
      >
        <Avatar id={id} name={name} />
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
