import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  IconCheck,
  IconFilter,
  IconPlus,
  IconSearch,
  IconUserPlus,
  IconX,
} from '@tabler/icons-react'
import { Avatar, AvatarBadge, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldLabel, FieldLegend, FieldSet } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { Skeleton } from '#/components/ui/skeleton'
import { useDebouncedSearchDraft } from '#/hooks/use-debounced-search-draft'
import { roleLabels } from '#/lib/authorization/permissions'
import { businessTripCandidatesQuery } from '../business-trips.queries'
import {
  defaultTripCandidateRoles,
  tripCandidateRoles,
} from '../business-trips.schemas'
import type { TripCandidateSearch } from '../business-trips.schemas'
import type { BusinessTripCandidate } from '../business-trips.types'

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
}

/**
 * Adds people to a trip, like the job crew picker: a name search, a role filter over the field
 * roles (HR, administrators and owners never appear) and a list where added people are marked
 * with a green check. The dialog stays open, so several people are added in one go.
 */
export function TripMemberPicker({
  actorId,
  selectedIds,
  disabled,
  onAdd,
}: {
  actorId: string
  selectedIds: readonly string[]
  disabled?: boolean
  onAdd: (candidate: BusinessTripCandidate) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [roles, setRoles] = useState<TripCandidateSearch['roles']>(
    defaultTripCandidateRoles,
  )
  const search = useDebouncedSearchDraft({ value: q, onCommit: setQ })
  const candidates = useQuery({
    ...businessTripCandidatesQuery(actorId, { q, roles }),
    enabled: open && roles.length > 0,
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="outline"
        depth="raised"
        disabled={disabled}
        className="w-full sm:w-auto"
        onClick={() => setOpen(true)}
      >
        <IconUserPlus data-icon="inline-start" aria-hidden="true" />
        თანამშრომლების დამატება
      </Button>
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-lg"
      >
        <DialogHeader className="shrink-0 border-b px-4 py-3.5 pr-12 md:px-6 md:py-4">
          <DialogTitle className="text-card-title">
            თანამშრომლების დამატება
          </DialogTitle>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4 md:p-6">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-control-gap">
            <Field>
              <FieldLabel htmlFor={`${id}-q`} className="sr-only">
                თანამშრომლის ძიება
              </FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <IconSearch aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  id={`${id}-q`}
                  maxLength={100}
                  placeholder="სახელი, მომხმარებელი ან თანამდებობა"
                  value={search.draft}
                  onChange={(event) => search.setDraft(event.target.value)}
                />
                {search.draft ? (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      aria-label="ძიების გასუფთავება"
                      onClick={() => {
                        search.setDraft('')
                        setQ('')
                      }}
                    >
                      <IconX aria-hidden="true" />
                    </InputGroupButton>
                  </InputGroupAddon>
                ) : null}
              </InputGroup>
            </Field>
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    depth="raised"
                    aria-label={`როლების ფილტრი, არჩეულია ${roles.length}`}
                  />
                }
              >
                <IconFilter aria-hidden="true" />
                როლები<Badge variant="secondary">{roles.length}</Badge>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-72 max-w-[calc(100vw-2rem)] gap-3 rounded-xl p-3 shadow-popover"
              >
                <PopoverHeader>
                  <PopoverTitle className="text-card-title">
                    როლებით გაფილტვრა
                  </PopoverTitle>
                </PopoverHeader>
                <FieldSet className="gap-1">
                  <FieldLegend variant="label" className="sr-only">
                    როლები
                  </FieldLegend>
                  {tripCandidateRoles.map((role) => (
                    <Field
                      key={role}
                      orientation="horizontal"
                      className="rounded-md px-2 py-2 hover:bg-accent"
                    >
                      <Checkbox
                        id={`${id}-${role}`}
                        checked={roles.includes(role)}
                        onCheckedChange={(checked) =>
                          setRoles(
                            tripCandidateRoles.filter((value) =>
                              value === role ? checked : roles.includes(value),
                            ),
                          )
                        }
                      />
                      <FieldLabel
                        htmlFor={`${id}-${role}`}
                        className="cursor-pointer text-sm font-normal"
                      >
                        {roleLabels[role]}
                      </FieldLabel>
                    </Field>
                  ))}
                  <div className="mt-2 border-t pt-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      depth="raised"
                      onClick={() => setRoles(defaultTripCandidateRoles)}
                    >
                      ნაგულისხმევი
                    </Button>
                  </div>
                </FieldSet>
              </PopoverContent>
            </Popover>
          </div>
          {candidates.data ? (
            <p className="text-caption tabular-nums" aria-live="polite">
              ნაჩვენებია {candidates.data.items.length} /{' '}
              {candidates.data.total}
            </p>
          ) : null}
          <div
            role="region"
            aria-label="თანამშრომლები"
            aria-busy={candidates.isFetching}
            tabIndex={0}
            className="app-scrollbar min-h-40 flex-1 overflow-y-auto overscroll-contain rounded-xl border"
          >
            {roles.length === 0 ? (
              <p className="p-4 text-caption">აირჩიეთ მინიმუმ ერთი როლი.</p>
            ) : candidates.isPending ? (
              <div role="status" className="flex flex-col gap-2 p-3">
                <span className="sr-only">სია იტვირთება</span>
                {[0, 1, 2].map((row) => (
                  <Skeleton
                    key={row}
                    aria-hidden="true"
                    className="h-12 w-full motion-reduce:animate-none"
                  />
                ))}
              </div>
            ) : candidates.isError ? (
              <p role="alert" className="p-4 text-caption text-destructive">
                სია ვერ ჩაიტვირთა. სცადეთ ხელახლა.
              </p>
            ) : candidates.data.items.length === 0 ? (
              <p className="p-4 text-caption">შედეგები ვერ მოიძებნა.</p>
            ) : (
              <ul className="divide-y">
                {candidates.data.items.map((candidate) => {
                  const added = selectedIds.includes(candidate.employeeId)
                  return (
                    <li
                      key={candidate.employeeId}
                      data-selected={added || undefined}
                      className="flex min-w-0 items-center gap-3 p-3 transition-colors data-selected:bg-primary/8"
                    >
                      <Avatar aria-hidden="true">
                        <AvatarFallback>
                          {initials(candidate.fullName)}
                        </AvatarFallback>
                        {added ? (
                          <AvatarBadge className="bg-green-600">
                            <IconCheck />
                          </AvatarBadge>
                        ) : null}
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="text-label break-words">
                          {candidate.fullName}
                        </p>
                        <p className="text-caption break-words">
                          {[
                            candidate.jobTitle,
                            ...candidate.roles.map((role) => roleLabels[role]),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {added ? (
                        <Badge variant="green">
                          <IconCheck aria-hidden="true" />
                          დამატებულია
                        </Badge>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          depth="raised"
                          aria-label={`${candidate.fullName}: დამატება`}
                          onClick={() => onAdd(candidate)}
                        >
                          <IconPlus aria-hidden="true" />
                          დამატება
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
        <DialogFooter className="m-0 shrink-0 border-t px-4 py-3 md:px-6 md:py-4">
          <Button type="button" onClick={() => setOpen(false)}>
            მზადაა
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
