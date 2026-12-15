import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconBuilding, IconMapPin } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Spinner } from '#/components/ui/spinner'
import { updateCompanyOffice } from '../jobs.functions'
import { companyOfficeQueryOptions } from '../jobs.queries'
import { companyOfficeFormSchema } from '../jobs.schemas'
import type { z } from 'zod'

/** The point picked on the map and the diameter the form starts from. */
export type CompanyOfficeDraft = {
  latitude: number
  longitude: number
  diameter: number
  /** Whether an office already exists, so the copy says "move" instead of "set". */
  moving: boolean
}

export function CompanyOfficeDialog({
  actorId,
  draft,
  open,
  onOpenChange,
}: {
  actorId: string
  draft: CompanyOfficeDraft | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-700/12 text-teal-700 dark:text-teal-400">
              <IconBuilding className="size-icon-lg" aria-hidden="true" />
            </span>
            <DialogTitle className="text-section-title">
              {draft?.moving ? 'ოფისის მდებარეობის შეცვლა' : 'ოფისის მონიშვნა'}
            </DialogTitle>
          </div>
          <DialogDescription>
            ოფისის ზონიდან სამუშაოს GPS მოწყობილობის გასვლა და დაბრუნება
            აღირიცხება.
          </DialogDescription>
        </DialogHeader>
        {draft ? (
          <OfficeForm
            key={`${draft.latitude}:${draft.longitude}:${draft.diameter}`}
            actorId={actorId}
            draft={draft}
            close={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function OfficeForm({
  actorId,
  draft,
  close,
}: {
  actorId: string
  draft: CompanyOfficeDraft
  close: () => void
}) {
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: async (value: z.output<typeof companyOfficeFormSchema>) => {
      const result = await updateCompanyOffice({ data: value })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    retry: false,
  })
  const defaultValues: z.input<typeof companyOfficeFormSchema> = {
    latitude: draft.latitude,
    longitude: draft.longitude,
    diameter: String(draft.diameter),
  }
  const form = useForm({
    defaultValues,
    validators: {
      onChange: companyOfficeFormSchema,
      onSubmit: companyOfficeFormSchema,
    },
    onSubmit: async ({ value }) => {
      const office = await mutation
        .mutateAsync(companyOfficeFormSchema.parse(value))
        .catch((error: unknown) => {
          toast.error(
            error instanceof Error && error.message
              ? error.message
              : 'ოფისის მდებარეობა ვერ შეინახა. სცადეთ ხელახლა.',
          )
          return null
        })
      if (!office) return
      client.setQueryData(companyOfficeQueryOptions(actorId).queryKey, office)
      toast.success('ოფისის მდებარეობა შენახულია.')
      close()
    },
  })
  return (
    <form
      noValidate
      className="flex flex-col gap-section-gap"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <div className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/30 p-3 text-sm">
        <IconMapPin
          className="mt-0.5 size-icon-md shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-caption">რუკაზე მონიშნული წერტილი</span>
          <span className="font-medium tabular-nums">
            {draft.latitude.toFixed(6)}, {draft.longitude.toFixed(6)}
          </span>
        </div>
      </div>
      <form.Field name="latitude">
        {(field) =>
          field.state.meta.errors.length ? (
            <FieldError errors={field.state.meta.errors} />
          ) : null
        }
      </form.Field>
      <form.Field name="diameter">
        {(field) => (
          <Field data-invalid={!field.state.meta.isValid}>
            <FieldLabel htmlFor="company-office-diameter">
              ზონის დიამეტრი (მ)
            </FieldLabel>
            <Input
              id="company-office-diameter"
              inputMode="numeric"
              className="tabular-nums"
              value={field.state.value}
              disabled={mutation.isPending}
              onBlur={field.handleBlur}
              onChange={(event) => field.handleChange(event.target.value)}
              aria-invalid={!field.state.meta.isValid}
              aria-describedby="company-office-diameter-description company-office-diameter-error"
            />
            <FieldDescription id="company-office-diameter-description">
              ზონა უნდა მოიცავდეს ოფისს და ავტოსადგომს.
            </FieldDescription>
            <FieldError
              id="company-office-diameter-error"
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <DialogFooter className="gap-control-gap">
            <Button
              type="button"
              variant="outline"
              depth="raised"
              onClick={close}
              disabled={pending}
            >
              გაუქმება
            </Button>
            <Button
              type="submit"
              depth="raised"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconBuilding data-icon="inline-start" aria-hidden="true" />
              )}
              შენახვა
            </Button>
          </DialogFooter>
        )}
      </form.Subscribe>
    </form>
  )
}
