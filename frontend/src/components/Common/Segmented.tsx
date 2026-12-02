type Option<T extends string> = { value: T; label: string }

type Props<T extends string> = {
  value: T
  options: readonly Option<T>[]
  onChange: (value: T) => void
  label: string
}

/**
 * Two-or-more exclusive views. Every option stays visible and the active one is
 * filled, so the current state is legible without reading a label twice.
 */
export default function Segmented<T extends string>({ value, options, onChange, label }: Props<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex h-9 items-center gap-0.5 rounded-full border border-line-300 bg-surface p-0.5"
    >
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`h-8 rounded-full px-3 text-sm tracking-cn transition-[background-color,color] duration-150 ${
            value === option.value
              ? 'bg-ink-950 font-medium text-white'
              : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
