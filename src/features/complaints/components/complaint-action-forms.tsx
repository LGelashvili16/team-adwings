import { useState } from 'react'
import { IconCheck, IconSend } from '@tabler/icons-react'
import { useForm, useStore } from '@tanstack/react-form'
import { useServerFn } from '@tanstack/react-start'
import { useQueryClient } from '@tanstack/react-query'
import { notificationKeys } from '#/features/notifications/notifications.queries'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Textarea } from '#/components/ui/textarea'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Spinner } from '#/components/ui/spinner'
import { AppSelect } from '#/components/common/app-select'
import { decideComplaint, sendComplaintReply } from '../complaints.functions'
import {
  complaintReplySchema,
  complaintStatusChangeSchema,
  complaintStatusSchema,
} from '../complaints.schemas'
import type { ComplaintStatus } from '../complaints.schemas'
import { complaintKeys } from '../complaints.queries'
import type { ComplaintDetail } from '../complaints.queries'
import { canChangeComplaintStatus } from '../complaints.rules'
import {
  complaintStatusChangeHint,
  complaintStatusLabels,
} from '../complaints.presentation'

export function ComplaintReplyForm({
  item,
  actorId,
}: {
  item: ComplaintDetail
  actorId: string
}) {
  const send = useServerFn(sendComplaintReply)
  const client = useQueryClient()
  const [error, setError] = useState('')
  const [submissionId, setSubmissionId] = useState(() => crypto.randomUUID())
  const form = useForm({
    defaultValues: { body: '' },
    validators: { onSubmit: complaintReplySchema.pick({ body: true }) },
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const result = await send({
          data: { id: item.id, submissionId, body: value.body },
        })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success('პასუხი გაგზავნილია.')
        form.reset()
        void client.invalidateQueries({
          queryKey: notificationKeys.own(actorId),
        })
        setSubmissionId(crypto.randomUUID())
        void client.invalidateQueries({ queryKey: complaintKeys.all(actorId) })
      } catch {
        const message = 'პასუხი ვერ გაიგზავნა. სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      }
    },
  })
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <FieldGroup className="gap-group-gap">
            <form.Field name="body">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="complaint-reply">
                    კომენტარი{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FieldLabel>
                  <Textarea
                    id="complaint-reply"
                    rows={4}
                    required
                    maxLength={5000}
                    placeholder="დაწერეთ კომენტარი"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    disabled={pending}
                    aria-invalid={!field.state.meta.isValid}
                    aria-describedby="complaint-reply-error"
                  />
                  <FieldError
                    id="complaint-reply-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button
              type="submit"
              depth="raised"
              className="w-full self-end sm:w-auto"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconSend data-icon="inline-start" aria-hidden="true" />
              )}
              კომენტარის დამატება
            </Button>
          </FieldGroup>
        )}
      </form.Subscribe>
    </form>
  )
}

export function ComplaintReviewForm({
  item,
  actorId,
}: {
  item: ComplaintDetail
  actorId: string
}) {
  const decide = useServerFn(decideComplaint)
  const reply = useServerFn(sendComplaintReply)
  const client = useQueryClient()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(item.revision)
  const [submissionId, setSubmissionId] = useState<string>(() =>
    crypto.randomUUID(),
  )
  // Keeping the current status means "comment only", which is offered only while in
  // review: a reviewer's first answer on a new complaint always starts or ends the review.
  const choices = complaintStatusSchema.options.filter(
    (status) =>
      (item.status === 'in_review' && status === 'in_review') ||
      canChangeComplaintStatus(item.status, status),
  )
  // Every state proposes review: a reviewer's first reply starts it, an in-review
  // complaint keeps it (comment only) and a completed one is reopened.
  const proposedStatus = 'in_review'
  const defaultValues: { status: ComplaintStatus; reason: string } = {
    status: proposedStatus,
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: complaintStatusChangeSchema.pick({
        status: true,
        reason: true,
      }),
    },
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const result =
          value.status === item.status
            ? await reply({
                data: { id: item.id, submissionId, body: value.reason },
              })
            : await decide({
                data: {
                  id: item.id,
                  revision,
                  status: value.status,
                  reason: value.reason,
                },
              })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          void client.invalidateQueries({
            queryKey: complaintKeys.all(actorId),
          })
          return
        }
        toast.success('საჩივარი განახლებულია.')
        setRevision(revision + 1)
        setSubmissionId(crypto.randomUUID())
        form.reset()
        void client.invalidateQueries({
          queryKey: notificationKeys.own(actorId),
        })
        void client.invalidateQueries({ queryKey: complaintKeys.all(actorId) })
      } catch {
        const message = 'ცვლილება ვერ შეინახა. სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      }
    },
  })
  const selectedStatus = useStore(form.store, (state) => state.values.status)
  const submitting = useStore(form.store, (state) => state.isSubmitting)
  // A comment does not depend on the revision (the server appends it as is), so live
  // changes are simply adopted while only a comment is being written. A status change
  // must be decided on current data, so it keeps the stale-revision guard below.
  const commentOnly = selectedStatus === item.status
  if (commentOnly && !submitting && item.revision > revision)
    setRevision(item.revision)
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <FieldGroup className="gap-group-gap">
            <form.Field name="status">
              {(field) => (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-control-gap">
                    <FieldLabel htmlFor="complaint-status-change">
                      სტატუსი
                    </FieldLabel>
                    <Field
                      className="w-full sm:w-48"
                      data-invalid={!field.state.meta.isValid}
                    >
                      <AppSelect
                        id="complaint-status-change"
                        describedBy="complaint-status-change-hint"
                        required
                        triggerClassName="h-control-md w-full"
                        value={field.state.value}
                        disabled={pending}
                        onBlur={field.handleBlur}
                        invalid={!field.state.meta.isValid}
                        onChange={(value) => {
                          const parsed = complaintStatusSchema.safeParse(value)
                          if (parsed.success) field.handleChange(parsed.data)
                        }}
                        items={choices.map((value) => ({
                          value,
                          label: complaintStatusLabels[value],
                        }))}
                      />
                      <FieldError
                        id="complaint-status-change-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  </div>
                  <FieldDescription id="complaint-status-change-hint">
                    {complaintStatusChangeHint(item.status, field.state.value)}
                  </FieldDescription>
                </div>
              )}
            </form.Field>
            {/* Own saves can reach SSE and the mutation response in either order. */}
            {!pending && !commentOnly && item.revision > revision ? (
              <Alert variant="warning">
                <AlertDescription>
                  საჩივარში ახალი ცვლილებაა. გადახედეთ ისტორიას და შემდეგ
                  შეინახეთ.
                </AlertDescription>
                <Button
                  type="button"
                  variant="outline"
                  depth="raised"
                  onClick={() => {
                    setRevision(item.revision)
                    // Keep the chosen status unless the change made it unavailable.
                    if (!choices.includes(selectedStatus))
                      form.setFieldValue('status', proposedStatus)
                    setError('')
                  }}
                >
                  გასაგებია
                </Button>
              </Alert>
            ) : null}
            <form.Field name="reason">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="complaint-reason">
                    კომენტარი{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FieldLabel>
                  <Textarea
                    id="complaint-reason"
                    required
                    rows={4}
                    maxLength={2000}
                    placeholder="დაწერეთ პასუხი ან განხილვის შედეგი"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    disabled={pending}
                    aria-invalid={!field.state.meta.isValid}
                    aria-describedby="complaint-reason-error"
                  />
                  <FieldError
                    id="complaint-reason-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <div className="flex justify-end">
              <Button
                type="submit"
                depth="raised"
                className="w-full sm:w-auto"
                disabled={
                  pending || (!commentOnly && revision !== item.revision)
                }
                aria-busy={pending}
              >
                {pending ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <IconCheck data-icon="inline-start" aria-hidden="true" />
                )}
                შენახვა
              </Button>
            </div>
          </FieldGroup>
        )}
      </form.Subscribe>
    </form>
  )
}
