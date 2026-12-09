import { IconAlertTriangle, IconCalendarPlus } from '@tabler/icons-react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { useStartDateEditor } from '../hooks/use-start-date-editor'
import type { Actor } from '#/lib/authorization/actor'

/** Warns that payroll cannot price an employee without an employment start date. */
export function SalaryStartDateNotice({
  actor,
  userId,
  name,
  hasStartDate,
}: {
  actor: Actor
  userId: string
  name: string
  hasStartDate: boolean
}) {
  const startDate = useStartDateEditor(actor)
  const canAdd = startDate.canAdd(userId)
  const pending = startDate.pendingUserId === userId
  return (
    <>
      {hasStartDate ? null : (
        <Alert variant="warning" role="status" className="rounded-2xl">
          <IconAlertTriangle aria-hidden="true" />
          <AlertTitle>დასაქმების თარიღი არ არის მითითებული</AlertTitle>
          <AlertDescription>
            <p>
              {canAdd
                ? 'სანამ დასაქმების თარიღს დაამატებთ, ხელფასი ვერ გამოითვლება.'
                : 'სანამ დასაქმების თარიღი არ დაემატება, ხელფასი ვერ გამოითვლება. თარიღს HR ამატებს.'}
            </p>
            {canAdd ? (
              <Button
                size="sm"
                variant="outline"
                depth="raised"
                className="mt-3 w-fit max-sm:w-full"
                disabled={pending}
                aria-busy={pending}
                onClick={() => void startDate.start({ userId, name })}
              >
                {pending ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <IconCalendarPlus
                    data-icon="inline-start"
                    aria-hidden="true"
                  />
                )}
                დასაქმების თარიღის დამატება
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      )}
      {/* Stays mounted after the save hides the notice, so the sheet can finish closing. */}
      {startDate.editor}
    </>
  )
}
