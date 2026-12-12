import type { ReactNode } from 'react'
import { IconAlertTriangle, IconRefresh, IconReload } from '@tabler/icons-react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { cn } from '#/lib/utils'
import { reloadPage } from '#/lib/reload-page'
import { toast } from 'sonner'
import { z } from 'zod'

export function PageReloadButton({
  className,
  variant = 'outline',
}: {
  className?: string
  variant?: 'outline' | 'default'
}) {
  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      depth="raised"
      className={className}
      onClick={reloadPage}
    >
      <IconReload data-icon="inline-start" aria-hidden="true" />
      გვერდის განახლება
    </Button>
  )
}

// A TanStack Query refetch result, or a server-function result inside it.
const refetchOutcomeSchema = z.object({
  isError: z.boolean(),
  data: z.object({ ok: z.boolean() }).partial().nullish(),
})

/**
 * Toasts the outcome when `onRetry` returns a refetch result. Callers that return
 * nothing already report their own outcome, so nothing is shown twice.
 */
async function retryWithOutcome(onRetry: () => void | Promise<unknown>) {
  const outcome = refetchOutcomeSchema.safeParse(await onRetry())
  if (!outcome.success) return
  if (outcome.data.isError || outcome.data.data?.ok === false)
    toast.error('მონაცემები ვერ ჩაიტვირთა. სცადეთ ხელახლა ან განაახლეთ გვერდი.')
  else toast.success('მონაცემები განახლდა.')
}

/**
 * Persistent message for data that could not load. Always offers a full page reload;
 * pass `onRetry` to also offer an in-place refetch that keeps the rest of the screen.
 */
export function LoadErrorAlert({
  title,
  children,
  onRetry,
  retrying = false,
  className,
}: {
  title?: ReactNode
  children: ReactNode
  onRetry?: () => void | Promise<unknown>
  retrying?: boolean
  className?: string
}) {
  return (
    <div className={cn('flex w-full flex-col items-start gap-3', className)}>
      <Alert variant="destructive">
        <IconAlertTriangle aria-hidden="true" />
        {title ? <AlertTitle>{title}</AlertTitle> : null}
        <AlertDescription>{children}</AlertDescription>
      </Alert>
      <div className="flex flex-wrap gap-2">
        {onRetry ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            depth="raised"
            disabled={retrying}
            aria-busy={retrying}
            onClick={() => void retryWithOutcome(onRetry)}
          >
            {retrying ? (
              <Spinner data-icon="inline-start" aria-hidden="true" />
            ) : (
              <IconRefresh data-icon="inline-start" aria-hidden="true" />
            )}
            ხელახლა ცდა
          </Button>
        ) : null}
        <PageReloadButton />
      </div>
    </div>
  )
}
