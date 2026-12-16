import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { IconDeviceFloppy, IconRoute } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '#/components/ui/input-group'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import { saveJobTravelDistanceFn } from '../gps-travel.functions'
import { jobTravelDistanceFormSchema } from '../gps-travel.schemas'
import type { JobTravelDistanceFormValues } from '../gps-travel.schemas'

/** `12.3 კმ` with at most one decimal. */
export function formatKilometres(meters: number) {
  const km = Math.round(meters / 100) / 10
  return `${km.toLocaleString('ka-GE', { maximumFractionDigits: 1 })} კმ`
}

/**
 * A GPS reviewer sets the road distance between the office and a job when the computed distance
 * (road route or straight line) is wrong, for example on mountain roads. The server applies it to
 * every month that is not paid yet and reopens the affected travel items.
 */
export function JobTravelDistanceSheet({
  jobId,
  jobTitle,
  overrideMeters,
  computedMeters,
  onSaved,
}: {
  jobId: string
  jobTitle: string
  /** HR's distance in force for the shown month; null when none. */
  overrideMeters: number | null
  /** Straight line times the road factor, shown for comparison; null when unknown. */
  computedMeters: number | null
  onSaved: () => Promise<void> | void
}) {
  const [open, setOpen] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  const call = useServerFn(saveJobTravelDistanceFn)
  const mutation = useMutation({
    mutationFn: (values: JobTravelDistanceFormValues) =>
      call({
        data: {
          jobId,
          distanceKm:
            values.distanceKm.trim() === '' ? null : Number(values.distanceKm),
          reason: values.reason,
        },
      }),
    retry: false,
  })
  const form = useForm({
    defaultValues: {
      distanceKm:
        overrideMeters === null
          ? ''
          : String(Math.round(overrideMeters / 100) / 10),
      reason: '',
    } satisfies JobTravelDistanceFormValues,
    validators: { onSubmit: jobTravelDistanceFormSchema },
    onSubmit: async ({ value }) => {
      const result = await mutation.mutateAsync(value).catch(() => null)
      if (!result?.ok) {
        toast.error(result?.message ?? 'მანძილი ვერ შეინახა. სცადეთ ხელახლა.')
        return
      }
      // The server applies it to every month not paid yet, so no single start month is shown.
      toast.success('მანძილი შეინახა. გადაუხდელი თვეები გადაითვლება.')
      setOpen(false)
      await onSaved()
    },
  })

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!mutation.isPending) setOpen(next)
        if (next) form.reset()
      }}
    >
      <SheetTrigger
        render={<Button variant="outline" depth="raised" size="xs" />}
      >
        <IconRoute data-icon="inline-start" aria-hidden="true" />
        მანძილი
      </SheetTrigger>
      <SheetContent
        ref={popupRef}
        initialFocus={popupRef}
        side="right"
        showCloseButton={!mutation.isPending}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md motion-reduce:transition-none"
      >
        <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 md:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary md:size-9">
              <IconRoute className="size-icon-lg" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <SheetTitle className="text-section-title">
                მანძილი ოფისიდან
              </SheetTitle>
              <SheetDescription className="text-caption">
                {jobTitle}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
          className="app-scrollbar flex min-h-0 flex-1 flex-col gap-section-gap overflow-y-auto p-4 md:p-6"
        >
          <fieldset disabled={mutation.isPending} className="contents">
            <FieldGroup className="gap-group-gap">
              <form.Field name="distanceKm">
                {(field) => (
                  <Field data-invalid={!field.state.meta.isValid}>
                    <FieldLabel htmlFor="travel-distance-km">
                      გზის სიგრძე ერთი მიმართულებით
                    </FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="travel-distance-km"
                        type="number"
                        inputMode="decimal"
                        min={0.1}
                        max={1000}
                        step={0.1}
                        className="tabular-nums"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(event.target.value)
                        }
                        aria-invalid={!field.state.meta.isValid}
                        aria-describedby="travel-distance-help travel-distance-error"
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>კმ</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                    <FieldDescription id="travel-distance-help">
                      {computedMeters === null
                        ? 'სამუშაოს კოორდინატები უცნობია, ამიტომ მანძილი ხელით უნდა მიეთითოს.'
                        : `ავტომატური: ${formatKilometres(computedMeters)}. ცარიელის დატოვებისას ავტომატური მანძილი აღდგება.`}
                    </FieldDescription>
                    <FieldError
                      id="travel-distance-error"
                      errors={field.state.meta.errors}
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="reason">
                {(field) => (
                  <Field data-invalid={!field.state.meta.isValid}>
                    <FieldLabel htmlFor="travel-distance-reason">
                      მიზეზი{' '}
                      <span className="font-normal text-muted-foreground">
                        (არასავალდებულო)
                      </span>
                    </FieldLabel>
                    <Textarea
                      id="travel-distance-reason"
                      className="min-h-16"
                      maxLength={500}
                      placeholder="მაგალითად: მთის გზა, სწორი ხაზით გაცილებით მოკლე ჩანს"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      aria-invalid={!field.state.meta.isValid}
                      aria-describedby="travel-distance-reason-error"
                    />
                    <FieldError
                      id="travel-distance-reason-error"
                      errors={field.state.meta.errors}
                    />
                  </Field>
                )}
              </form.Field>
            </FieldGroup>
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(pending) => (
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    depth="raised"
                    className="w-full sm:w-auto"
                    disabled={pending}
                    aria-busy={pending}
                  >
                    {pending ? (
                      <Spinner data-icon="inline-start" aria-hidden="true" />
                    ) : (
                      <IconDeviceFloppy
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                    )}
                    შენახვა
                  </Button>
                </div>
              )}
            </form.Subscribe>
          </fieldset>
        </form>
      </SheetContent>
    </Sheet>
  )
}
