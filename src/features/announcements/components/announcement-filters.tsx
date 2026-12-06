import { useForm, useStore } from '@tanstack/react-form'
import {
  IconAdjustmentsHorizontal,
  IconSearch,
  IconX,
} from '@tabler/icons-react'
import {
  FilterResetButton,
  PILL_FILTER_SELECT_CLASS,
} from '#/components/common/filter-reset-button'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useIsMobile } from '#/hooks/use-mobile'
import { useUrlFilterForm } from '#/hooks/use-url-filter-form'
import { cn } from '#/lib/utils'
import {
  announcementFilterSchema,
  announcementSearchSchema,
} from '../announcements.schemas'
import type { AnnouncementSearch } from '../announcements.schemas'

const statuses = {
  all: 'ყველა განცხადება',
  unread: 'წაუკითხავი',
  read: 'წაკითხული',
}
const signature = (search: AnnouncementSearch) =>
  JSON.stringify([
    search.q,
    search.status,
    search.sort,
    search.page,
    search.announcementId,
  ])

export function AnnouncementFilters({
  search,
  onChange,
}: {
  search: AnnouncementSearch
  onChange: (next: AnnouncementSearch, replace?: boolean) => void
}) {
  const isMobile = useIsMobile()
  const form = useForm({
    defaultValues: { q: search.q },
    validators: {
      onChange: announcementFilterSchema,
      onSubmit: announcementFilterSchema,
    },
    onSubmit: ({ value }) => commitQuery(value.q),
  })
  const draftQuery = useStore(form.store, (state) => state.values.q)
  const { claimNavigation, resetDraft } = useUrlFilterForm({
    form,
    appliedKey: signature(search),
    urlValues: { q: search.q },
    draft: draftQuery,
    isDraftApplied: draftQuery.trim() === search.q,
    onDebouncedCommit: () => void form.handleSubmit(),
  })
  /** Search text replaces the history entry; other filter changes push a new one. */
  function commit(next: AnnouncementSearch, replace?: true) {
    if (!claimNavigation(signature(next))) return
    if (replace) onChange(next, replace)
    else onChange(next)
  }
  function commitQuery(q: string) {
    commit({ ...search, q: q.trim(), page: 1, announcementId: undefined }, true)
  }
  const activeCount =
    (search.q.trim() ? 1 : 0) +
    (search.status !== 'all' ? 1 : 0) +
    (search.sort !== 'newest' ? 1 : 0)
  const hasFilters = activeCount > 0

  const fields = (
    <FieldGroup
      className={cn(
        isMobile
          ? 'flex flex-col gap-control-gap'
          : 'flex flex-row flex-wrap items-start gap-control-gap',
      )}
    >
      <form.Field name="q">
        {(field) => (
          <Field
            className={cn(isMobile ? 'w-full' : 'min-w-0 md:w-72')}
            data-invalid={!field.state.meta.isValid}
          >
            <FieldLabel htmlFor="announcements-search" className="sr-only">
              განცხადების ძიება
            </FieldLabel>
            <InputGroup className="h-control-md rounded-full px-1">
              <InputGroupAddon>
                <IconSearch
                  className="size-icon-sm md:size-icon-md"
                  aria-hidden="true"
                />
              </InputGroupAddon>
              <InputGroupInput
                id="announcements-search"
                className="h-full"
                placeholder="სათაური ან ტექსტი"
                value={field.state.value}
                onBlur={field.handleBlur}
                aria-invalid={!field.state.meta.isValid}
                aria-describedby="announcements-search-error"
                onChange={(event) => field.handleChange(event.target.value)}
              />
              {field.state.value ? (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    className="rounded-full"
                    aria-label="ძიების გასუფთავება"
                    onClick={() => {
                      field.handleChange('')
                      commitQuery('')
                    }}
                  >
                    <IconX aria-hidden="true" />
                  </InputGroupButton>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
            <FieldError
              id="announcements-search-error"
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      <Field className={cn(isMobile ? 'w-full' : 'w-full md:w-auto')}>
        <FieldLabel htmlFor="announcements-status" className="sr-only">
          წაკითხვის სტატუსი
        </FieldLabel>
        <Select
          value={search.status}
          onValueChange={(value) => {
            const parsed = announcementSearchSchema.safeParse({
              ...search,
              q: form.state.values.q,
              status: value,
              page: 1,
              announcementId: undefined,
            })
            if (parsed.success) commit(parsed.data)
          }}
        >
          <SelectTrigger
            id="announcements-status"
            className={PILL_FILTER_SELECT_CLASS}
          >
            <SelectValue>{statuses[search.status]}</SelectValue>
          </SelectTrigger>
          <SelectContent className="w-max min-w-(--anchor-width) max-w-[calc(100vw-2rem)]">
            <SelectGroup>
              {Object.entries(statuses).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {hasFilters ? (
        <FilterResetButton
          onClick={() => {
            resetDraft({ q: '' })
            commit({
              ...search,
              q: '',
              status: 'all',
              sort: 'newest',
              page: 1,
              announcementId: undefined,
            })
          }}
        />
      ) : null}
    </FieldGroup>
  )

  return (
    <form
      className="w-full"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      {isMobile ? (
        <div className="rounded-xl border bg-card px-3 shadow-card">
          <Accordion>
            <AccordionItem value="filters">
              <AccordionTrigger className="items-center py-2.5 text-sm hover:no-underline">
                <span className="flex items-center gap-control-gap font-medium">
                  <IconAdjustmentsHorizontal
                    className="size-icon-md text-muted-foreground"
                    aria-hidden="true"
                  />
                  ფილტრები
                  {activeCount > 0 ? (
                    <Badge variant="secondary" className="tabular-nums">
                      {activeCount}
                    </Badge>
                  ) : null}
                </span>
              </AccordionTrigger>
              <AccordionContent className="pt-1 pb-3">
                {fields}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      ) : (
        fields
      )}
    </form>
  )
}
