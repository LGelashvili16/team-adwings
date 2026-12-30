import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleDashed,
  IconClockPlay,
  IconLock,
  IconLuggage,
  IconMapPin,
  IconUsers,
} from '@tabler/icons-react'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { PILL_FILTER_SELECT_CLASS } from '#/components/common/filter-reset-button'
import { cn } from '#/lib/utils'
import { companyAttendanceStatusFilterSchema } from '../company-attendance.schemas'
import type { Icon } from '@tabler/icons-react'
import type { z } from 'zod'

type StatusFilter = z.output<typeof companyAttendanceStatusFilterSchema>

// The highlighted option recolors all its descendants, so the tones are marked important.
const tones = {
  neutral:
    'bg-secondary text-secondary-foreground! *:text-secondary-foreground!',
  green:
    'bg-badge-green text-badge-green-foreground! *:text-badge-green-foreground!',
  blue: 'bg-badge-blue text-badge-blue-foreground! *:text-badge-blue-foreground!',
  yellow:
    'bg-badge-yellow text-badge-yellow-foreground! *:text-badge-yellow-foreground!',
  red: 'bg-badge-red text-badge-red-foreground! *:text-badge-red-foreground!',
  sky: 'bg-badge-sky text-badge-sky-foreground! *:text-badge-sky-foreground!',
}

/** Each option's tone matches the badge of the same status in the attendance table. */
const statuses: ReadonlyArray<{
  value: StatusFilter
  label: string
  icon: Icon
  tone: keyof typeof tones
}> = [
  {
    value: 'all',
    label: 'ყველა დასწრება',
    icon: IconUsers,
    tone: 'neutral',
  },
  {
    value: 'working',
    label: 'სამუშაოზეა',
    icon: IconClockPlay,
    tone: 'green',
  },
  {
    value: 'recorded',
    label: 'სამუშაო დაასრულა',
    icon: IconCircleCheck,
    tone: 'neutral',
  },
  {
    value: 'not-recorded',
    label: 'არ დაუწყია მუშაობა',
    icon: IconCircleDashed,
    tone: 'neutral',
  },
  {
    value: 'business-trip',
    label: 'მივლინებაში',
    icon: IconLuggage,
    tone: 'blue',
  },
  {
    value: 'needs-check',
    label: 'გადასამოწმებელი',
    icon: IconAlertTriangle,
    tone: 'yellow',
  },
  {
    value: 'blocked',
    label: 'შესვლა დაბლოკილია',
    icon: IconLock,
    tone: 'red',
  },
  {
    value: 'in-gps-zone',
    label: 'GPS ზონაში',
    icon: IconMapPin,
    tone: 'sky',
  },
]

function StatusLabel({ status }: { status: (typeof statuses)[number] }) {
  const StatusIcon = status.icon
  return (
    <>
      <StatusIcon
        aria-hidden="true"
        className={cn('size-5 rounded-md p-[3px]', tones[status.tone])}
      />
      {status.label}
    </>
  )
}

/** The attendance directory's status filter. */
export function CompanyAttendanceStatusFilter({
  value,
  onChange,
}: {
  value: StatusFilter
  onChange: (value: StatusFilter) => void
}) {
  const selected = statuses.find((status) => status.value === value)
  return (
    <Select
      items={statuses}
      value={value}
      onValueChange={(next) => {
        const parsed = companyAttendanceStatusFilterSchema.safeParse(next)
        if (parsed.success) onChange(parsed.data)
      }}
    >
      <SelectTrigger
        aria-label="დასწრების სტატუსი"
        className={PILL_FILTER_SELECT_CLASS}
      >
        <SelectValue>
          {selected ? <StatusLabel status={selected} /> : null}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {statuses.map((status) => (
            <SelectItem key={status.value} value={status.value}>
              <StatusLabel status={status} />
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
