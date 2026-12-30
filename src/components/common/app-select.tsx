import { cn } from 'cn'
import { Fragment } from 'react'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'

type AppSelectOption = { value: string; label: string }
type AppSelectOptions =
  | { items: ReadonlyArray<AppSelectOption>; groups?: undefined }
  | {
      items?: undefined
      /** Options under visible headings, separated from each other. */
      groups: ReadonlyArray<{
        label: string
        items: ReadonlyArray<AppSelectOption>
      }>
    }

export function AppSelect({
  id,
  value,
  items,
  groups,
  disabled,
  invalid,
  onChange,
  onBlur,
  required,
  triggerClassName,
  describedBy,
}: AppSelectOptions & {
  id: string
  value: string
  disabled?: boolean
  invalid?: boolean
  onChange: (value: string) => void
  onBlur?: () => void
  required?: boolean
  triggerClassName?: string
  /** Extra description element IDs, read after the field's own error message. */
  describedBy?: string
}) {
  const options = items ?? groups.flatMap((group) => group.items)
  return (
    <Select
      required={required}
      value={value}
      items={options}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
      disabled={disabled}
      onOpenChange={(open) => {
        if (!open) onBlur?.()
      }}
    >
      <SelectTrigger
        id={id}
        aria-invalid={invalid}
        aria-describedby={
          describedBy ? `${id}-error ${describedBy}` : `${id}-error`
        }
        className={cn(
          'w-full dark:shadow-control-raised dark:active:shadow-control-pressed',
          triggerClassName,
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {groups ? (
          groups.map((group, index) => (
            <Fragment key={group.label}>
              {index > 0 ? <SelectSeparator /> : null}
              <SelectGroup>
                <SelectLabel>{group.label}</SelectLabel>
                <AppSelectItems items={group.items} />
              </SelectGroup>
            </Fragment>
          ))
        ) : (
          <SelectGroup>
            <AppSelectItems items={items} />
          </SelectGroup>
        )}
      </SelectContent>
    </Select>
  )
}

function AppSelectItems({ items }: { items: ReadonlyArray<AppSelectOption> }) {
  return items.map((item) => (
    <SelectItem key={item.value} value={item.value}>
      {item.label}
    </SelectItem>
  ))
}
