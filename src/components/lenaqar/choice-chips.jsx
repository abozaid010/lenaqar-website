"use client";

import { Check } from "lucide-react";

// Same chip look as the place picker (`request-place-picker.jsx`).
const chipBase =
  "inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
const chipOff = "border-gray-300 bg-white text-gray-800 hover:border-gray-400";
const chipOn = "border-primary bg-primary text-white";

/**
 * One choice from a row of chips, all on one line (scrolls sideways when it does not
 * fit). One tap picks a chip; a tap on the picked chip clears it.
 *
 * @param {{
 *   label: string,
 *   options: { value: string, label: string }[],
 *   value: string,
 *   onChange: (value: string, option: { value: string }) => void,
 *   isSelected?: (option: { value: string }, value: string) => boolean,
 *   required?: boolean,
 *   hint?: string,
 *   error?: string,
 *   endSlot?: import("react").ReactNode,
 *   grid?: boolean,
 * }} props
 *
 * `endSlot` (e.g. a "Required" checkbox) joins the chip row: one shared border, the
 * chips on the start side and the slot on the end side. Without it, nothing changes.
 *
 * `grid` shows every chip with no sideways scroll: two equal columns on a phone, one row of
 * four from `sm` up (made for four short choices, e.g. delivery).
 */
export default function ChoiceChips({
  label,
  options,
  value,
  onChange,
  isSelected = (option, current) => option.value === current,
  required = false,
  hint,
  error,
  endSlot = null,
  grid = false,
}) {
  const chips = (
    <div
      className={
        grid
          ? "grid grid-cols-2 gap-2 sm:grid-cols-4"
          : "-mx-1 flex flex-nowrap gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      }
    >
      {options.map((option) => {
        const selected = isSelected(option, value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(selected ? "" : option.value, option)}
            className={`${chipBase} ${grid ? "justify-center" : ""} ${selected ? chipOn : chipOff}`}
          >
            {selected ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
  return (
    <fieldset className="min-w-0 space-y-2" aria-invalid={error ? true : undefined}>
      <legend className="text-sm font-medium text-gray-800">
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </legend>
      {hint ? <p className="text-xs text-gray-600">{hint}</p> : null}
      {endSlot ? (
        <div className="flex items-stretch rounded-md border border-gray-300 bg-white focus-within:border-primary">
          <div className="min-w-0 flex-1 px-2 pt-2">{chips}</div>
          {endSlot}
        </div>
      ) : (
        chips
      )}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </fieldset>
  );
}
