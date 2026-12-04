import { IconAlertCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'

export function ReviewSheetLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="დასწრებით გამოთვლები იტვირთება"
      className="flex flex-col gap-4 p-4 sm:p-6"
    >
      <Skeleton className="h-32 rounded-xl" aria-hidden="true" />
      <Skeleton className="h-20 rounded-xl" aria-hidden="true" />
      <Skeleton className="h-64 rounded-xl" aria-hidden="true" />
    </div>
  )
}

/** Shows the server's safe Georgian message when available, otherwise a generic retry hint. */
export function ReviewSheetError({ message }: { message: string | null }) {
  return (
    <div className="p-4 sm:p-6">
      <Alert variant="destructive">
        <IconAlertCircle aria-hidden="true" />
        <AlertDescription>
          {message ?? 'გამოთვლები ვერ ჩაიტვირთა. სცადეთ ხელახლა.'}
        </AlertDescription>
      </Alert>
    </div>
  )
}
