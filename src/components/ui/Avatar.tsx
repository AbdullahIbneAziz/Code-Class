import { avatarColor, initialOf } from "@/lib/ui/avatar";

const colours = { lilac: "bg-lilac", mint: "bg-mint", sun: "bg-sun", mist: "bg-info" } as const;
const sizes = { sm: "size-8 text-sm", md: "size-10 text-base", lg: "size-14 text-2xl" } as const;

/** Decorative: the name is always shown next to it. */
export function Avatar({ id, name, size = "md" }: { id: string; name: string; size?: keyof typeof sizes }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full border-2 border-outline font-display font-extrabold ${avatarColor(id) === "mist" ? "text-ink" : "text-on-fill"} ${colours[avatarColor(id)]} ${sizes[size]}`}
    >
      {initialOf(name)}
    </span>
  );
}
