import { useId, useRef } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'
import { IconTrash } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Skeleton } from '#/components/ui/skeleton'
import { ConfirmModalContent } from '#/components/common/confirm-modal-content'
import { useModal } from '#/hooks/use-modal'
import { formatGeorgianDateTime } from '#/lib/date-format'
import {
  defaultNotificationRetentionPeriod,
  notificationCleanupSchema,
  notificationRetentionLabels,
  notificationRetentionPeriodSchema,
} from '../notification-cleanup.schemas'
import { notificationCleanupPreviewQuery } from '../notification-cleanup.queries'
import type { NotificationCleanupPreview } from '../notifications.types'
import {
  formatNotificationCount,
  useNotificationCleanup,
} from '../hooks/use-notification-cleanup'

const retentionOptions = notificationRetentionPeriodSchema.options.map(
  (value) => ({ value, label: notificationRetentionLabels[value] }),
)

// Notification timestamps are shown in company time everywhere in the inbox.
const formatCutoff = (cutoffAt: string) =>
  formatGeorgianDateTime(cutoffAt, 'Asia/Tbilisi')

export function NotificationCleanupCard({ actorId }: { actorId: string }) {
  const fieldId = useId()
  const { openModal } = useModal()
  const submitting = useRef(false)
  const cleanup = useNotificationCleanup(actorId)
  const form = useForm({
    defaultValues: { retentionPeriod: defaultNotificationRetentionPeriod },
    validators: {
      onChange: notificationCleanupSchema,
      onSubmit: notificationCleanupSchema,
    },
    onSubmit: ({ value }) => {
      if (!preview.data) return
      const { cutoffAt, deletableCount } = preview.data
      openModal(
        <ConfirmModalContent
          confirmLabel="სამუდამოდ წაშლა"
          confirmVariant="destructive"
          submitting={submitting}
          body={
            <Alert variant="warning">
              <AlertDescription>
                წაიშლება {formatNotificationCount(deletableCount)} შეტყობინება,
                რომლებიც შეიქმნა {formatCutoff(cutoffAt)}-მდე. დარჩება
                შეტყობინებები პერიოდიდან „
                {notificationRetentionLabels[value.retentionPeriod]}“.
              </AlertDescription>
            </Alert>
          }
          onConfirm={async () => {
            await cleanup.mutateAsync(value)
            return true
          }}
        />,
        {
          title: 'ძველი შეტყობინებების წაშლა',
          description:
            'შეტყობინებები წაიშლება ყველა მომხმარებლისთვის და აღარ აღდგება.',
          canClose: () => !submitting.current,
        },
      )
    },
  })
  const retentionPeriod = useStore(
    form.store,
    (state) => state.values.retentionPeriod,
  )
  const preview = useQuery(
    notificationCleanupPreviewQuery(actorId, retentionPeriod),
  )
  const deletableCount = preview.data?.deletableCount ?? 0

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>ძველი შეტყობინებების გასუფთავება</CardTitle>
          <CardDescription>
            აირჩიეთ, რა პერიოდის შეტყობინებები დარჩეს. უფრო ძველი შეტყობინებები
            სამუდამოდ წაიშლება ყველა მომხმარებლისთვის.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-group-gap">
          <form.Field name="retentionPeriod">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor={`${fieldId}-retention`}>
                  შესანახი პერიოდი
                </FieldLabel>
                <Select
                  items={retentionOptions}
                  value={field.state.value}
                  disabled={cleanup.isPending}
                  onValueChange={(next) => {
                    const parsed =
                      notificationRetentionPeriodSchema.safeParse(next)
                    if (parsed.success) field.handleChange(parsed.data)
                  }}
                >
                  <SelectTrigger
                    id={`${fieldId}-retention`}
                    className="w-full sm:w-64"
                    aria-invalid={!field.state.meta.isValid}
                    aria-describedby={`${fieldId}-preview ${fieldId}-error`}
                    onBlur={field.handleBlur}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {retentionOptions.map(({ value, label }) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldError
                  id={`${fieldId}-error`}
                  errors={field.state.meta.errors}
                />
              </Field>
            )}
          </form.Field>
          <CleanupPreview id={`${fieldId}-preview`} query={preview} />
        </CardContent>
        <CardFooter className="justify-end">
          <Button
            type="submit"
            variant="destructive"
            depth="raised"
            disabled={
              cleanup.isPending || preview.isPending || deletableCount === 0
            }
          >
            <IconTrash data-icon="inline-start" aria-hidden="true" />
            გასუფთავება
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}

function CleanupPreview({
  id,
  query,
}: {
  id: string
  query: UseQueryResult<NotificationCleanupPreview>
}) {
  if (query.isPending)
    return (
      <div
        id={id}
        role="status"
        aria-busy="true"
        aria-label="წასაშლელი შეტყობინებები ითვლება"
      >
        <Skeleton className="h-14 w-full rounded-lg" aria-hidden="true" />
      </div>
    )
  if (query.isError)
    return (
      <Alert id={id} variant="destructive">
        <AlertDescription>
          წასაშლელი შეტყობინებების რაოდენობა ვერ დაითვალა. განაახლეთ გვერდი და
          სცადეთ ხელახლა.
        </AlertDescription>
      </Alert>
    )
  const { cutoffAt, deletableCount, totalCount } = query.data
  return (
    <Alert id={id} variant={deletableCount > 0 ? 'warning' : 'default'}>
      <AlertDescription aria-live="polite">
        {deletableCount > 0
          ? `წაიშლება ${formatNotificationCount(deletableCount)} შეტყობინება ${formatNotificationCount(totalCount)}-დან, შექმნილი ${formatCutoff(cutoffAt)}-მდე.`
          : `${formatCutoff(cutoffAt)}-მდე შექმნილი შეტყობინებები არ არის.`}
      </AlertDescription>
    </Alert>
  )
}
