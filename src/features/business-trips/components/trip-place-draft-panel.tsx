import { useId } from 'react'
import {
  IconCheck,
  IconFlag,
  IconMapPinPlus,
  IconPencil,
} from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'

export type TripDraftMode = 'add' | 'edit' | 'start'

const titles: Record<TripDraftMode, string> = {
  add: 'ახალი ადგილი',
  edit: 'ადგილის შეცვლა',
  start: 'გასვლის ადგილი',
}
const confirmLabels: Record<TripDraftMode, string> = {
  add: 'დამატება',
  edit: 'შენახვა',
  start: 'გასვლის ადგილად დაყენება',
}
const icons = { add: IconMapPinPlus, edit: IconPencil, start: IconFlag }

/**
 * The place being picked on the route map, shown right under it: its name and the confirm and
 * cancel actions. The drive there is shown in the sheet on the map itself.
 * Grouped beside the map it changes, so picking a place never leaves the page.
 */
export function TripPlaceDraftPanel({
  mode,
  label,
  error,
  hasPlace,
  onLabelChange,
  onConfirm,
  onCancel,
}: {
  mode: TripDraftMode
  label: string
  error: string
  hasPlace: boolean
  onLabelChange: (label: string) => void
  onConfirm: () => void
  onCancel: () => void
}) {
  const id = useId()
  const Icon = icons[mode]
  return (
    <section
      aria-label={titles[mode]}
      className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 md:p-4"
    >
      <div className="flex items-center gap-2">
        <Icon className="size-icon-md text-primary" aria-hidden="true" />
        <h3 className="text-label">{titles[mode]}</h3>
        {!hasPlace ? (
          <span className="text-caption">· მოძებნეთ ან დააწკაპუნეთ რუკაზე</span>
        ) : null}
      </div>
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={`${id}-label`}>
          დასახელება
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        </FieldLabel>
        <Input
          id={`${id}-label`}
          required
          value={label}
          maxLength={200}
          placeholder={
            mode === 'start'
              ? 'მაგალითად: ზესტაფონის საწყობი'
              : 'მაგალითად: ბათუმის ობიექტი'
          }
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-error`}
          onChange={(event) => onLabelChange(event.target.value)}
          onKeyDown={(event) => {
            // Enter confirms the place instead of submitting the whole trip form.
            if (event.key === 'Enter') {
              event.preventDefault()
              onConfirm()
            }
          }}
        />
        <FieldError
          id={`${id}-error`}
          errors={error ? [{ message: error }] : []}
        />
      </Field>
      <div className="flex flex-col-reverse gap-control-gap sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          depth="raised"
          onClick={onCancel}
        >
          გაუქმება
        </Button>
        <Button type="button" onClick={onConfirm}>
          <IconCheck data-icon="inline-start" aria-hidden="true" />
          {confirmLabels[mode]}
        </Button>
      </div>
    </section>
  )
}
