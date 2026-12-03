import { useEffect, useId, useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useInfiniteQuery } from '@tanstack/react-query'
import { IconSearch, IconFilter, IconUserPlus, IconX } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Card, CardHeader, CardTitle, CardContent } from '#/components/ui/card'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { roleLabels } from '#/lib/authorization/permissions'
import { Badge } from '#/components/ui/badge'
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
} from '#/components/ui/popover'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupButton,
} from '#/components/ui/input-group'
import {
  Field,
  FieldLabel,
  FieldError,
  FieldGroup,
  FieldSet,
  FieldLegend,
} from '#/components/ui/field'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { readCandidates } from '../teams.functions'
import { teamCandidateFiltersSchema, teamsPageSize } from '../teams.schemas'
import { teamsKey } from '../teams.queries'
import { teamMemberRoles, TeamWorkflowError } from '../teams.rules'
import type { TeamCandidate } from './team-editor'
import { TeamCandidateRow } from './team-candidate-row'

export function TeamMemberPicker({
  actorId,
  currentTeamId = null,
  selected,
  disabled,
  onAdd,
}: {
  actorId: string
  currentTeamId?: string | null
  selected: Array<string>
  disabled: boolean
  onAdd: (person: TeamCandidate) => void
}) {
  const [filters, setFilters] = useState(() =>
    teamCandidateFiltersSchema.parse({
      q: '',
      roles: ['production_specialist'],
    }),
  )
  const [draft, setDraft] = useState(filters)
  const root = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const fieldId = useId()
  const form = useForm({
    defaultValues: filters,
    validators: { onChange: teamCandidateFiltersSchema },
  })
  useEffect(() => {
    const timer = setTimeout(() => {
      const parsed = teamCandidateFiltersSchema.safeParse(draft)
      if (parsed.success) {
        setFilters(parsed.data)
        if (root.current) root.current.scrollTop = 0
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [draft])
  const query = useInfiniteQuery({
    queryKey: [...teamsKey(actorId), 'candidates', 'infinite', filters],
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }) => {
      const result = await readCandidates({
        data: { ...filters, page: pageParam },
        signal,
      })
      if (!result.ok) throw new TeamWorkflowError(result.message)
      return result.value
    },
    getNextPageParam: (page, _pages, pageNumber) =>
      page.items.length === teamsPageSize &&
      pageNumber * teamsPageSize < page.total
        ? pageNumber + 1
        : undefined,
    retry: false,
  })
  const {
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = query
  useEffect(() => {
    if (
      !root.current ||
      !sentinel.current ||
      !hasNextPage ||
      isFetchingNextPage ||
      isFetchNextPageError ||
      typeof IntersectionObserver === 'undefined'
    )
      return
    let requested = false
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !requested) {
          requested = true
          void fetchNextPage()
        }
      },
      { root: root.current, rootMargin: '80px' },
    )
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    filters,
  ])
  const items = [
    ...new Map(
      (query.data?.pages.flatMap((page) => page.items) ?? []).map((person) => [
        person.userId,
        person,
      ]),
    ).values(),
  ]
  const total = query.data?.pages[0]?.total ?? 0
  async function loadMore() {
    try {
      await fetchNextPage({ throwOnError: true })
      toast.success('თანამშრომლების სია განახლებულია.')
    } catch {
      toast.error('სიის ჩატვირთვა ვერ მოხერხდა. სცადეთ ხელახლა.')
    }
  }
  return (
    <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-3.5 sm:px-5">
        <CardTitle className="flex items-center gap-2.5 text-card-title">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/70 text-muted-foreground">
            <IconUserPlus className="size-3.5" aria-hidden="true" />
          </span>
          თანამშრომლები
        </CardTitle>
        {!query.isPending && !(query.isError && !query.data) ? (
          <p className="text-caption tabular-nums" aria-live="polite">
            ნაჩვენებია {items.length} / {total}
          </p>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col p-0">
        <FieldGroup className="gap-3 border-b border-border/60 bg-muted/10 px-4 py-3 sm:px-5">
          <div className="flex flex-col gap-2 sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <form.Field name="q">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor={`${fieldId}-name`} className="sr-only">
                    სახელის, მომხმარებლის ან თანამდებობის ძიება
                  </FieldLabel>
                  <InputGroup className="h-control-md rounded-full px-1">
                    <InputGroupAddon>
                      <IconSearch
                        className="size-icon-sm md:size-icon-md"
                        aria-hidden="true"
                      />
                    </InputGroupAddon>
                    <InputGroupInput
                      id={`${fieldId}-name`}
                      className="h-full"
                      disabled={disabled}
                      value={draft.q}
                      maxLength={100}
                      placeholder="სახელის, მომხმარებლის ან თანამდებობის ძიება"
                      onChange={(event) => {
                        setDraft((current) => ({
                          ...current,
                          q: event.target.value,
                        }))
                        field.handleChange(event.target.value)
                      }}
                      aria-invalid={!field.state.meta.isValid}
                    />
                    {draft.q && (
                      <InputGroupAddon align="inline-end">
                        <InputGroupButton
                          size="icon-xs"
                          className="rounded-full"
                          aria-label="ძიების გასუფთავება"
                          disabled={disabled}
                          onClick={() => {
                            setDraft((current) => ({ ...current, q: '' }))
                            field.handleChange('')
                          }}
                        >
                          <IconX aria-hidden="true" />
                        </InputGroupButton>
                      </InputGroupAddon>
                    )}
                  </InputGroup>
                  <FieldError errors={field.state.meta.errors} />
                </Field>
              )}
            </form.Field>
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    depth="raised"
                    className="h-control-md w-full rounded-full sm:w-auto"
                    disabled={disabled}
                    aria-label={`როლების ფილტრი, არჩეულია ${draft.roles.length}`}
                  />
                }
              >
                <IconFilter aria-hidden="true" />
                როლები<Badge variant="secondary">{draft.roles.length}</Badge>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-72 max-w-[calc(100vw-2rem)] gap-3 rounded-2xl p-3 shadow-popover"
              >
                <PopoverHeader>
                  <PopoverTitle>როლებით გაფილტვრა</PopoverTitle>
                </PopoverHeader>
                <form.Field name="roles">
                  {(field) => (
                    <FieldSet className="gap-1">
                      <FieldLegend variant="label" className="sr-only">
                        როლები
                      </FieldLegend>
                      {teamMemberRoles.map((role) => (
                        <Field
                          key={role}
                          orientation="horizontal"
                          className="rounded-md px-2 py-2 hover:bg-accent"
                        >
                          <Checkbox
                            id={`${fieldId}-${role}`}
                            checked={draft.roles.includes(role)}
                            disabled={disabled}
                            onCheckedChange={(checked) => {
                              const roles = teamMemberRoles.filter((value) =>
                                value === role
                                  ? checked
                                  : draft.roles.includes(value),
                              )
                              field.handleChange(roles)
                              setDraft((current) => ({ ...current, roles }))
                            }}
                          />
                          <FieldLabel
                            htmlFor={`${fieldId}-${role}`}
                            className="cursor-pointer text-sm font-normal"
                          >
                            {roleLabels[role]}
                          </FieldLabel>
                        </Field>
                      ))}
                      <FieldError errors={field.state.meta.errors} />
                      <div className="mt-2 flex items-center border-t pt-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={disabled}
                          onClick={() => {
                            field.handleChange(['production_specialist'])
                            setDraft((current) => ({
                              ...current,
                              roles: ['production_specialist'],
                            }))
                          }}
                        >
                          ნაგულისხმევი
                        </Button>
                      </div>
                    </FieldSet>
                  )}
                </form.Field>
              </PopoverContent>
            </Popover>
          </div>
        </FieldGroup>
        {query.isPending ? (
          <div role="status" aria-busy="true" className="p-4 sm:p-5">
            <span className="sr-only">თანამშრომლები იტვირთება</span>
            <div className="flex flex-col gap-3" aria-hidden="true">
              {[0, 1, 2].map((value) => (
                <Skeleton key={value} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          </div>
        ) : query.isError && !query.data ? (
          <div className="p-4 sm:p-5">
            <Alert variant="destructive">
              <AlertDescription>
                თანამშრომლები ვერ ჩაიტვირთა. შეცვალეთ ფილტრი ან გახსენით სია
                ხელახლა.
              </AlertDescription>
            </Alert>
          </div>
        ) : (
          <>
            <div
              ref={root}
              className="max-h-80 overflow-y-auto overscroll-contain"
              role="region"
              aria-label="თანამშრომლების სია"
              tabIndex={0}
            >
              <ul className="divide-y divide-border/60">
                {items.map((person) => (
                  <TeamCandidateRow
                    key={person.userId}
                    person={person}
                    currentTeamId={currentTeamId}
                    picked={selected.includes(person.userId)}
                    disabled={disabled}
                    onAdd={onAdd}
                  />
                ))}
              </ul>
              {!items.length && (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  {filters.q || !filters.roles.length
                    ? 'ამ ფილტრებით თანამშრომლები ვერ მოიძებნა.'
                    : 'მოქმედი თანამშრომლები არჩეული როლებით ჯერ არ არიან.'}
                </p>
              )}
              <div ref={sentinel} className="h-1" aria-hidden="true" />
              {isFetchingNextPage && (
                <div
                  className="flex items-center justify-center gap-2 p-4"
                  role="status"
                  aria-busy="true"
                >
                  <Spinner />
                  თანამშრომლები იტვირთება
                </div>
              )}
            </div>
            {hasNextPage && (
              <div className="border-t border-border/60 p-3 sm:px-5">
                <Button
                  type="button"
                  variant="outline"
                  depth="raised"
                  className="w-full"
                  disabled={isFetchingNextPage}
                  aria-busy={isFetchingNextPage}
                  onClick={() => {
                    void loadMore()
                  }}
                >
                  {isFetchingNextPage && <Spinner />}
                  {isFetchNextPageError ? 'ხელახლა ცდა' : 'მეტის ჩატვირთვა'}
                </Button>
              </div>
            )}
            {isFetchNextPageError && (
              <div className="border-t border-border/60 p-4 sm:px-5">
                <Alert variant="destructive">
                  <AlertDescription>
                    დარჩენილი თანამშრომლები ვერ ჩაიტვირთა. უკვე ჩატვირთული სია
                    შენარჩუნებულია.
                  </AlertDescription>
                </Alert>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
