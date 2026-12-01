import { parseUkLocal, type UkZone } from "@/lib/time/uk";
import { inputRoomyClass, muted, mutedFaint } from "@/lib/ui/styles";

const input = inputRoomyClass;

export function UkDateTimeField({
  name,
  label,
  optional = false,
  defaultValue,
  needsZoneChoice = false,
  disabled = false,
  hint,
}: {
  name: string;
  label: string;
  optional?: boolean;
  defaultValue?: { date: string; time: string; zone: UkZone };
  needsZoneChoice?: boolean;
  disabled?: boolean;
  hint?: string;
}) {
  // A stored time that falls in the repeated hour must keep its zone on re-save.
  const defaultAmbiguous =
    !!defaultValue && parseUkLocal(defaultValue.date, defaultValue.time).ok === false &&
    (parseUkLocal(defaultValue.date, defaultValue.time) as { reason: string }).reason === "ambiguous";
  const showZone = needsZoneChoice || defaultAmbiguous;
  const zoneDefault = defaultAmbiguous ? defaultValue.zone : undefined;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">
        {label} <span className={`text-xs ${mutedFaint}`}>(UK time{optional ? ", optional" : ""})</span>
      </legend>
      <div className="flex flex-wrap gap-3">
        <input
          type="date"
          name={`${name}Date`}
          aria-label={`${label} date`}
          defaultValue={defaultValue?.date}
          required={!optional && !disabled}
          disabled={disabled}
          className={input}
        />
        <input
          type="time"
          name={`${name}Time`}
          aria-label={`${label} time`}
          defaultValue={defaultValue?.time}
          required={!optional && !disabled}
          disabled={disabled}
          className={input}
        />
      </div>
      {hint && <p className={`text-sm ${muted}`}>{hint}</p>}
      {showZone && !disabled && (
        <fieldset className="text-sm">
          <legend className="font-medium">BST (first time) or GMT (second time)?</legend>
          <label className="mr-4 inline-flex min-h-10 items-center gap-2">
            <input type="radio" name={`${name}Zone`} value="BST" defaultChecked={zoneDefault === "BST"} required />BST (first time)
          </label>
          <label className="inline-flex min-h-10 items-center gap-2">
            <input type="radio" name={`${name}Zone`} value="GMT" defaultChecked={zoneDefault === "GMT"} required />GMT (second time)
          </label>
        </fieldset>
      )}
    </fieldset>
  );
}
