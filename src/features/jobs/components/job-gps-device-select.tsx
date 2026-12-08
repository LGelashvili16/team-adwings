import { useState } from 'react'
import { IconCheck, IconChevronDown, IconGps, IconX } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { JobAssignmentPicker } from './job-assignment-picker'

type SelectedDevice = { id: string; name: string }

/** Shared GPS device choice for job creation and the assignment dialog. */
export function JobGpsDeviceSelect({
  actorId,
  id,
  device,
  disabled,
  invalid,
  describedBy,
  onChange,
}: {
  actorId: string
  id: string
  device: SelectedDevice | null
  disabled: boolean
  invalid?: boolean
  describedBy?: string
  onChange: (device: SelectedDevice | null) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex gap-control-gap">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              depth="raised"
              disabled={disabled}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              data-selected={device ? true : undefined}
              className="h-auto min-h-control-md min-w-0 flex-1 justify-start whitespace-normal text-left data-selected:border-primary/40 data-selected:bg-primary/8 data-selected:py-2 data-selected:hover:bg-primary/12"
            />
          }
        >
          {device ? (
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
              aria-hidden="true"
            >
              <IconGps />
            </span>
          ) : (
            <IconGps aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1 break-words">
            {device?.name ?? 'მოწყობილობის არჩევა'}
          </span>
          {device ? (
            <Badge variant="green">
              <IconCheck aria-hidden="true" />
              არჩეულია
            </Badge>
          ) : null}
          <IconChevronDown aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent className="w-80 max-w-[calc(100vw-3rem)]" align="start">
          {/* The popup unmounts after closing; a condition here would empty it mid-fade. */}
          <JobAssignmentPicker
            actorId={actorId}
            kind="devices"
            selected={device ? [device.id] : []}
            disabled={disabled}
            onSelect={(selected) => {
              onChange({ id: selected.id, name: selected.name })
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
      {device ? (
        <Button
          type="button"
          variant="outline"
          depth="raised"
          size="icon"
          aria-label="GPS მოწყობილობის მოხსნა"
          disabled={disabled}
          onClick={() => onChange(null)}
        >
          <IconX aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  )
}
