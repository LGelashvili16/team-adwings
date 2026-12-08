import { IconUserPlus, IconX } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { JobPersonAvatar } from './job-person-avatar'
import type { JobAssignmentPerson } from '../jobs.types'

/** The crew draft inside the assignment and job creation dialogs, styled to stand apart from the candidate list. */
export function JobAssignedEmployees({
  people,
  disabled,
  emptyHint = 'შემსრულებლები ჯერ არ არიან დამატებული. აირჩიეთ ქვემოთ სიიდან.',
  onRemove,
}: {
  people: Array<JobAssignmentPerson>
  disabled: boolean
  emptyHint?: string
  onRemove: (person: JobAssignmentPerson) => void
}) {
  if (!people.length) {
    return (
      <div className="flex items-center gap-control-gap rounded-xl border border-dashed px-3 py-4 text-muted-foreground md:px-4">
        <IconUserPlus className="size-icon-md shrink-0" aria-hidden="true" />
        <p className="text-caption md:text-sm">{emptyHint}</p>
      </div>
    )
  }
  return (
    <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto overscroll-contain">
      {people.map((person) => (
        <li
          key={person.id}
          className="flex min-w-0 animate-in items-center gap-2.5 rounded-xl border border-primary/25 bg-primary/8 p-2 fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none md:gap-3 md:p-2.5"
        >
          <JobPersonAvatar name={person.name} added />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium break-words md:text-sm">
              {person.name}
            </p>
            {person.jobTitle ? (
              <p className="text-caption break-words">{person.jobTitle}</p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="outline"
            depth="raised"
            size="icon-sm"
            aria-label={`${person.name} ამოღება`}
            disabled={disabled}
            className="hover:text-destructive"
            onClick={() => onRemove(person)}
          >
            <IconX aria-hidden="true" />
          </Button>
        </li>
      ))}
    </ul>
  )
}
