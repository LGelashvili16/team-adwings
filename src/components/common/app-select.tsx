import { cn } from 'cn'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'

export function AppSelect({
  id,
  value,
  items,
  disabled,
  invalid,
  onChange,
  onBlur,
  required,
  triggerClassName,
  describedBy,
}: {
  id: string
  value: string
  items: Array<{ value: string; label: string }>
  disabled?: boolean
  invalid?: boolean
  onChange: (value: string) => void
  onBlur?: () => void
  required?: boolean
  triggerClassName?: string
  /** Extra description element IDs, read after the field's own error message. */
  describedBy?: string
}) {
  return (
    <Select
      required={required}
      value={value}
      items={items}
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
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
