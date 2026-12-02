export function Logo({ size = "sm", onDark = false }: { size?: "sm" | "lg"; onDark?: boolean }) {
  const big = size === "lg";
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center rounded-xl border-2 border-outline bg-sun font-mono font-bold text-on-fill ${big ? "size-12 text-xl" : "size-9 text-base"}`}
      >
        {">_"}
      </span>
      <span className={`font-display font-extrabold tracking-[-0.02em] ${big ? "text-3xl" : "text-xl"} ${onDark ? "text-white" : "text-ink"}`}>
        codeclass
      </span>
    </span>
  );
}
