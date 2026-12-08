import { useId, useState } from 'react'
import { IconUserPlus } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldError,
  FieldLabel,
  FieldTitle,
} from '#/components/ui/field'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { JobAssignedEmployees } from './job-assigned-employees'
import { JobAssignmentPicker } from './job-assignment-picker'
import { JobGpsDeviceSelect } from './job-gps-device-select'
import type { JobAssignmentPerson } from '../jobs.types'

type FieldErrors = Array<{ message?: string } | undefined>

/**
 * Crew fields for a new job. The form stores only identifiers; display names
 * stay here so the picker never has to be re-queried to render the draft.
 */
export function JobCrewDeviceField({
  actorId,
  disabled,
  errors,
  onChange,
}: {
  actorId: string
  disabled: boolean
  errors: FieldErrors
  onChange: (id: string | null) => void
}) {
  const id = useId()
  const [device, setDevice] = useState<{ id: string; name: string } | null>(
    null,
  )
  const invalid = errors.length > 0
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>GPS მოწყობილობა</FieldLabel>
      <JobGpsDeviceSelect
        actorId={actorId}
        id={id}
        device={device}
        disabled={disabled}
        invalid={invalid}
        describedBy={invalid ? `${id}-error` : undefined}
        onChange={(next) => {
          setDevice(next)
          onChange(next?.id ?? null)
        }}
      />
      <FieldError id={`${id}-error`} errors={errors} />
    </Field>
  )
}

export function JobCrewEmployeesField({
  actorId,
  disabled,
  errors,
  onChange,
}: {
  actorId: string
  disabled: boolean
  errors: FieldErrors
  onChange: (ids: Array<string>) => void
}) {
  const [people, setPeople] = useState<Array<JobAssignmentPerson>>([])
  const [open, setOpen] = useState(false)
  function change(next: Array<JobAssignmentPerson>) {
    setPeople(next)
    onChange(next.map((person) => person.id))
  }
  return (
    <Field data-invalid={errors.length > 0}>
      <div className="flex items-center justify-between gap-control-gap">
        <FieldTitle>
          შემსრულებლები
          <Badge
            variant={people.length ? 'default' : 'secondary'}
            className="tabular-nums"
          >
            {people.length}
          </Badge>
        </FieldTitle>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                depth="raised"
                size="sm"
                disabled={disabled}
                aria-label="შემსრულებლის დამატება"
              />
            }
          >
            <IconUserPlus aria-hidden="true" />
            დამატება
          </PopoverTrigger>
          <PopoverContent className="w-96 max-w-[calc(100vw-2rem)]" align="end">
            {/* The popup unmounts after closing; a condition here would empty it mid-fade. */}
            <JobAssignmentPicker
              actorId={actorId}
              kind="employees"
              selected={people.map((person) => person.id)}
              disabled={disabled}
              onSelect={(person) => {
                // The popover stays open so several people can be added in one pass.
                if (!people.some((entry) => entry.id === person.id))
                  change([
                    ...people,
                    {
                      id: person.id,
                      name: person.name,
                      jobTitle: person.jobTitle,
                    },
                  ])
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      <JobAssignedEmployees
        people={people}
        disabled={disabled}
        emptyHint="შემსრულებლები ჯერ არ არიან დამატებული."
        onRemove={(person) =>
          change(people.filter((entry) => entry.id !== person.id))
        }
      />
      <FieldError errors={errors} />
    </Field>
  )
}
