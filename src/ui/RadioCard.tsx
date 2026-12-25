import { useId } from 'react';

interface RadioCardProps {
  /** Shared by the cards that exclude each other. */
  name: string;
  title: string;
  hint: string;
  checked: boolean;
  onSelect: () => void;
}

export function RadioCard({ name, title, hint, checked, onSelect }: RadioCardProps) {
  const hintId = useId();
  const titleId = useId();
  return (
    <label className="flex cursor-pointer gap-3 rounded-lg border border-slate-300 p-3 hover:bg-slate-50 has-checked:border-brand has-checked:ring-1 has-checked:ring-brand">
      <input
        type="radio"
        name={name}
        checked={checked}
        aria-labelledby={titleId}
        aria-describedby={hintId}
        onChange={onSelect}
        className="mt-0.5 size-4 shrink-0 accent-brand"
      />
      <span className="min-w-0">
        <span id={titleId} className="block font-medium break-words text-slate-900">
          {title}
        </span>
        <span id={hintId} className="block text-xs text-slate-600">
          {hint}
        </span>
      </span>
    </label>
  );
}
