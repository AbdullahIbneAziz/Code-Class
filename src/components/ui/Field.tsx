import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

type ControlProps = { "aria-describedby"?: string; "aria-invalid"?: boolean };

/**
 * Label + hint + error around one control. The control gets aria-describedby (hint and error ids) and
 * aria-invalid, so assistive tech reads them with the field. `errorId` + `invalid` link an error that is
 * rendered elsewhere (for example a form-level notice) to this control.
 */
export function Field({
  id,
  label,
  error,
  hint,
  errorId,
  invalid,
  children,
}: {
  id: string;
  label: ReactNode;
  error?: string | null;
  hint?: ReactNode;
  errorId?: string;
  invalid?: boolean;
  children: ReactNode;
}) {
  const hintId = `${id}-hint`;
  const ownErrorId = `${id}-error`;
  const isInvalid = Boolean(error) || Boolean(invalid);
  const ids = [
    hint ? hintId : null,
    error ? ownErrorId : null,
    invalid && errorId ? errorId : null,
  ].filter(Boolean);
  const control = isValidElement<ControlProps>(children)
    ? cloneElement(children as ReactElement<ControlProps>, {
        ...(ids.length > 0
          ? { "aria-describedby": [(children.props as ControlProps)["aria-describedby"], ...ids].filter(Boolean).join(" ") }
          : {}),
        ...(isInvalid ? { "aria-invalid": true } : {}),
      })
    : children;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold text-ink">
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {control}
      {error ? (
        <p id={ownErrorId} role="alert" className="text-sm font-semibold text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
