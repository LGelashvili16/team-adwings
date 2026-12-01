import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { cn } from '#/lib/utils'
import { employmentDirectoryStatusSchema } from '../employment.schemas'

const options = [
  { value: 'current', label: 'მოქმედი თანამშრომლები' },
  { value: 'former', label: 'ყოფილი თანამშრომლები' },
] as const

export function EmploymentDirectoryFilter({
  id,
  value,
  onChange,
  triggerClassName,
}: {
  id?: string
  value: 'current' | 'former' | undefined
  onChange: (value: 'current' | 'former') => void
  triggerClassName?: string
}) {
  return (
    <Select
      items={options}
      value={value ?? 'current'}
      onValueChange={(selection) => {
        const parsed = employmentDirectoryStatusSchema.safeParse(selection)
        if (parsed.success) onChange(parsed.data)
      }}
    >
      <SelectTrigger
        id={id}
        aria-label="დასაქმების სტატუსი"
        className={cn('w-full sm:w-auto', triggerClassName)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map(({ value: option, label }) => (
            <SelectItem key={option} value={option}>
              {label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
