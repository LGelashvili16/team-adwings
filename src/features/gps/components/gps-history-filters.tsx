import { useForm } from '@tanstack/react-form'
import { IconAdjustmentsHorizontal, IconParking } from '@tabler/icons-react'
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
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useIsMobile } from '#/hooks/use-mobile'
import { useUrlFilterForm } from '#/hooks/use-url-filter-form'
import { cn } from '#/lib/utils'
import {
  gpsDefaultMinStop,
  gpsHistoryFilterSchema,
  gpsMinStopMinutes,
  gpsTodayInTbilisi,
} from '../gps.schemas'
import { GpsHistoryRange } from './gps-history-range'
import type { GpsHistorySearch } from '../gps.schemas'

// The threshold decides which standstills the timeline, map and totals count as stops.
const minStopItems = gpsMinStopMinutes.map((minutes) => ({
  value: String(minutes),
  label: `მინ. გაჩერება: ${minutes} წთ`,
}))

const signature = (search: GpsHistorySearch) =>
  JSON.stringify([search.from, search.to, search.minStop])

export function GpsHistoryFilters({
  search,
  onChange,
}: {
  search: GpsHistorySearch
  onChange: (search: GpsHistorySearch) => void
}) {
  const isMobile = useIsMobile()
  const today = gpsTodayInTbilisi()
  const form = useForm({
    defaultValues: search,
    validators: {
      onChange: gpsHistoryFilterSchema,
      onSubmit: gpsHistoryFilterSchema,
    },
    onSubmit: ({ value }) => commit(value),
  })
  // Every control commits immediately, so the hook only follows Back/Forward and resets.
  const { claimNavigation, resetDraft } = useUrlFilterForm({
    form,
    appliedKey: signature(search),
    urlValues: search,
    draft: search,
    isDraftApplied: true,
    onDebouncedCommit: () => undefined,
  })
  function commit(value: GpsHistorySearch) {
    const parsed = gpsHistoryFilterSchema.safeParse(value)
    if (!parsed.success) return
    if (claimNavigation(signature(parsed.data))) onChange(parsed.data)
  }

  const rangeChanged = search.from !== today || search.to !== today
  const activeCount =
    (rangeChanged ? 1 : 0) + (search.minStop !== gpsDefaultMinStop ? 1 : 0)

  const fields = (
    <FieldGroup
      className={cn(
        isMobile
          ? 'flex flex-col gap-control-gap'
          : 'flex flex-row flex-wrap items-start gap-control-gap',
      )}
    >
      <Field className={cn(isMobile ? 'w-full' : 'w-auto')}>
        <GpsHistoryRange
          key={`${search.from}:${search.to}`}
          value={search}
          onChange={(range) => {
            form.setFieldValue('from', range.from)
            form.setFieldValue('to', range.to)
            commit({ ...form.state.values, ...range })
          }}
        />
      </Field>
      <form.Field name="minStop">
        {(field) => (
          <Field
            className={cn(isMobile ? 'w-full' : 'w-auto')}
            data-invalid={!field.state.meta.isValid}
          >
            <FieldLabel htmlFor="gps-history-min-stop" className="sr-only">
              გაჩერების მინიმალური ხანგრძლივობა
            </FieldLabel>
            <Select
              value={String(field.state.value)}
              items={minStopItems}
              onValueChange={(value) => {
                const parsed = gpsHistoryFilterSchema.shape.minStop.safeParse(
                  Number(value),
                )
                if (!parsed.success) return
                field.handleChange(parsed.data)
                commit({ ...form.state.values, minStop: parsed.data })
              }}
            >
              <SelectTrigger
                id="gps-history-min-stop"
                aria-invalid={!field.state.meta.isValid}
                aria-describedby="gps-history-min-stop-error"
                title="რამდენი ხანი უნდა იდგეს მანქანა, რომ გაჩერებად ჩაითვალოს"
                className={PILL_FILTER_SELECT_CLASS}
              >
                <IconParking
                  className="size-icon-sm text-muted-foreground md:size-icon-md"
                  aria-hidden="true"
                />
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="w-max max-w-[min(20rem,calc(100vw-2rem))] min-w-(--anchor-width)">
                <SelectGroup>
                  <SelectLabel className="whitespace-normal">
                    უფრო მოკლე შეჩერება, მაგალითად შუქნიშანზე, მგზავრობის
                    ნაწილად ჩაითვლება.
                  </SelectLabel>
                  {minStopItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldError
              id="gps-history-min-stop-error"
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      {activeCount > 0 ? (
        <FilterResetButton
          onClick={() => {
            const defaults: GpsHistorySearch = {
              from: today,
              to: today,
              minStop: gpsDefaultMinStop,
            }
            resetDraft(defaults)
            onChange(defaults)
          }}
        />
      ) : null}
    </FieldGroup>
  )

  return (
    <form
      noValidate
      aria-label="მდებარეობის ისტორიის ფილტრები"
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
