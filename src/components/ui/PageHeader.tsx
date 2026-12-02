import type { ReactNode } from "react";
import { titleDisplay } from "@/lib/ui/styles";

export function PageHeader({
  eyebrow,
  title,
  highlight,
  actions,
  sub,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  highlight?: ReactNode;
  actions?: ReactNode;
  /** Muted line under the title. */
  sub?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-2 font-mono text-xs font-bold uppercase tracking-wider text-muted">{eyebrow}</p> : null}
        <h1 className={`${titleDisplay} [overflow-wrap:anywhere]`}>
          {title}
          {highlight ? (
            <>
              {" "}
              <span className="rounded-lg bg-sun px-2 text-on-fill [box-decoration-break:clone]">{highlight}</span>
            </>
          ) : null}
        </h1>
        {sub ? <p className="mt-1 text-muted">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
    </header>
  );
}
