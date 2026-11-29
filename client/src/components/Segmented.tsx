interface Props<T extends string | number> {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

export function Segmented<T extends string | number>({ value, options, onChange, disabled, ariaLabel }: Props<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex overflow-hidden rounded border border-hmi-line">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`px-3 py-1 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              on ? 'bg-hmi-sel/25 text-white' : 'bg-hmi-raised text-hmi-dim hover:text-hmi-text'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
