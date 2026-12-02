import { useState } from 'react'
import type { RefObject } from 'react'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { useModal } from '#/hooks/use-modal'
import type { ApprovedLeave } from '#/features/leave/leave.types'

export function StartNonworkingDayConfirmation({
  start,
  submitting,
  leaveKind,
}: {
  start: () => Promise<boolean>
  submitting: RefObject<boolean>
  leaveKind?: ApprovedLeave['kind']
}) {
  const { closeModal } = useModal()
  const [pending, setPending] = useState(false)
  async function confirm() {
    if (submitting.current) return
    submitting.current = true
    setPending(true)
    try {
      const success = await start()
      submitting.current = false
      if (success) closeModal()
    } finally {
      submitting.current = false
      setPending(false)
    }
  }
  return (
    <div className="flex flex-col gap-group-gap">
      <p className="text-body text-muted-foreground">
        {leaveKind
          ? `${leaveKind === 'sick_leave' ? 'დღეს ბიულეტენზე ხართ.' : leaveKind === 'vacation' ? 'დღეს შვებულებაში ხართ.' : 'დღეს Day off გაქვთ.'} გსურთ მუშაობის დაწყება? გაგრძელების შემთხვევაში სამუშაო დრო აღირიცხება.`
          : 'დღეს თქვენი განრიგით არასამუშაო დღეა. დაწყების შემთხვევაში დრო აღირიცხება განრიგის გარეთ მუშაობად და საჭიროებს ხელმძღვანელის განხილვას.'}
      </p>
      <div className="flex flex-col-reverse gap-control-gap border-t pt-4 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          depth="raised"
          disabled={pending}
          onClick={closeModal}
        >
          გაუქმება
        </Button>
        <Button
          depth="raised"
          disabled={pending}
          aria-busy={pending}
          onClick={() => void confirm()}
        >
          {pending ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : null}
          მუშაობის დაწყება
        </Button>
      </div>
    </div>
  )
}
