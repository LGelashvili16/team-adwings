import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'

/** Selected alongside the real values whenever every option is chosen. */
const everyChoice = 'all'

/**
 * A pill-shaped multi-choice filter with checkbox rows. The first row selects
 * every option; at least one option always stays selected, because an empty
 * filter would show nothing.
 */
export function MultiChoiceFilter<TChoice extends string>({
  id,
  allLabel,
  summary,
  summaries,
  options,
  value,
  onChange,
}: {
  id: string
  allLabel: string
  /** Trigger text describing the current selection. */
  summary: string
  /** Every trigger text the selection can produce, so the width stays fixed. */
  summaries: ReadonlyArray<string>
  options: ReadonlyArray<{ value: TChoice; label: string }>
  value: ReadonlyArray<TChoice>
  onChange: (value: Array<TChoice>) => void
}) {
  const everything = value.length === options.length
  const selected: Array<string> = everything
    ? [everyChoice, ...value]
    : [...value]
  return (
    <Select
      multiple
      value={selected}
      onValueChange={(next) => {
        const choices = options
          .map((option) => option.value)
          .filter((choice) => next.includes(choice))
        if (!everything && next.includes(everyChoice))
          return onChange(options.map((option) => option.value))
        // Unticking "all" while everything is chosen has no smaller meaning.
        if (everything && choices.length === options.length) return
        if (choices.length) onChange(choices)
      }}
    >
      <SelectTrigger
        id={id}
        className="w-full rounded-full px-3 text-xs md:text-sm dark:shadow-control-raised dark:active:shadow-control-pressed data-[size=default]:h-control-md"
      >
        <SelectValue>
          {() => (
            // All possible texts share one grid cell and only the current one is
            // visible, so the pill keeps the width of the longest and the filter
            // row does not shift while options are ticked.
            <span className="grid">
              <span className="col-start-1 row-start-1 whitespace-nowrap">
                {summary}
              </span>
              {summaries.map((text) => (
                <span
                  key={text}
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1 whitespace-nowrap"
                >
                  {text}
                </span>
              ))}
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        className="w-max min-w-(--anchor-width) max-w-[calc(100vw-2rem)]"
      >
        <SelectGroup>
          <SelectItem value={everyChoice} indicator="checkbox">
            {allLabel}
          </SelectItem>
        </SelectGroup>
        <SelectSeparator />
        <SelectGroup>
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              indicator="checkbox"
              // The last chosen option cannot be cleared.
              disabled={value.length === 1 && value[0] === option.value}
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
