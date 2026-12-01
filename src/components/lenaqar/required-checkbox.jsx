"use client";

import { useId } from "react";
import toast from "react-hot-toast";
import { takeRequiredHint } from "@/lib/lenaqar/buy-request-criteria";

function localStore() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The "Required *" segment joined to the end of a field (same control as the CRM
 * requirement editor's `RequirementModeField`). Ticked = required: a unit that misses
 * it is never an exact match. Unticked = the default, it only ranks.
 * It stays visible but dimmed and disabled while the field has no value.
 * The first few ticks show a toast that explains it.
 *
 * @param {{ checked: boolean, enabled: boolean, onChange: (next: boolean) => void, label: string, title: string, disabledTitle: string, hintToast: string, testId?: string }} props
 */
export default function RequiredCheckbox({
  checked,
  enabled,
  onChange,
  label,
  title,
  disabledTitle,
  hintToast,
  testId,
}) {
  const id = useId();
  const on = checked && enabled;

  const handleChange = () => {
    if (!enabled) return;
    if (!checked && takeRequiredHint(localStore())) {
      toast(hintToast, { icon: "ℹ️", duration: 6000 });
    }
    onChange(!checked);
  };

  return (
    <label
      htmlFor={id}
      title={enabled ? title : disabledTitle}
      className={`flex shrink-0 select-none items-center gap-1.5 self-stretch rounded-e-md border-s px-3 text-xs font-semibold transition-colors ${
        enabled ? "cursor-pointer" : "cursor-not-allowed opacity-40"
      } ${on ? "border-primary/30 bg-primary/10 text-primary" : "border-gray-200 bg-gray-50 text-gray-600"}`}
    >
      <input
        id={id}
        type="checkbox"
        checked={on}
        disabled={!enabled}
        onChange={handleChange}
        data-testid={testId}
        className="h-4 w-4 cursor-[inherit] rounded border-gray-300 accent-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      />
      <span className="whitespace-nowrap">
        {label}
        <span className="ms-0.5 text-red-500" aria-hidden="true">
          *
        </span>
      </span>
    </label>
  );
}
