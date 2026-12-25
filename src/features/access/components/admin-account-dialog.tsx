import { useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { IconDevicesOff, IconLockOpen, IconUserOff } from '@tabler/icons-react'
import { cn } from 'cn'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Spinner } from '#/components/ui/spinner'
import { performAdminAccountAction } from '../admin-access.functions'
import { adminAccountActionSchema } from '../admin-access.schemas'
import { useAdminAccountChange } from '../hooks/use-admin-account-change'
import { AccountReasonField } from './account-reason-field'
import type { AdminAccount } from '../admin-access.types'
import type { z } from 'zod'

type ActionInput = z.infer<typeof adminAccountActionSchema>
export type AdminAccountAction = ActionInput['action']
export const adminActions = {
  suspend: {
    label: 'წვდომის შეჩერება',
    description:
      'ანგარიშში შესვლა შეწყდება და ყველა სესია გაუქმდება. დასწრების ისტორია შენარჩუნდება.',
    confirm: 'შეჩერება',
    success: 'ანგარიშის წვდომა შეჩერებულია.',
    icon: IconUserOff,
    destructive: true,
  },
  restore: {
    label: 'წვდომის აღდგენა',
    description:
      'ანგარიშში შესვლა აღდგება. თანამშრომლის დასაქმების სტატუსი უცვლელი რჩება.',
    confirm: 'აღდგენა',
    success: 'ანგარიშის წვდომა აღდგენილია.',
    icon: IconLockOpen,
    destructive: false,
  },
  revoke_sessions: {
    label: 'ყველა მოწყობილობიდან გამოსვლა',
    description:
      'მომხმარებელს ყველა მოწყობილობაზე ხელახლა შესვლა დასჭირდება. გააქტიურებისა და აღდგენის არსებული კოდებიც გაუქმდება.',
    confirm: 'გამოსვლა',
    success: 'ანგარიშის სესიები გაუქმებულია.',
    icon: IconDevicesOff,
    destructive: true,
  },
} as const satisfies Record<AdminAccountAction, unknown>

/**
 * Confirms one immediate account action and names its consequence.
 * Keep it mounted while closed: a dialog that mounts already open skips its opening transition.
 */
export function AdminAccountDialog({
  open,
  account,
  action,
  returnFocus = null,
  onClose,
}: {
  open: boolean
  /** Both stay set while closing, so the content remains until the transition ends. */
  account: AdminAccount | null
  action: AdminAccountAction | null
  /** Receives focus after closing; the menu item that opened the dialog is gone by then. */
  returnFocus?: HTMLElement | null
  onClose: () => void
}) {
  const [pending, setPending] = useState(false)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose()
      }}
    >
      <DialogContent
        finalFocus={() => (returnFocus?.isConnected ? returnFocus : true)}
        showCloseButton={false}
        className="gap-5 rounded-2xl shadow-popover sm:max-w-md"
      >
        {account && action ? (
          <AccountActionForm
            account={account}
            action={action}
            onPendingChange={setPending}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Mounted anew for every opening, so a previous reason or error never returns. */
function AccountActionForm({
  account,
  action,
  onPendingChange,
  onClose,
}: {
  account: AdminAccount
  action: AdminAccountAction
  onPendingChange: (pending: boolean) => void
  onClose: () => void
}) {
  const content = adminActions[action]
  const change = useAdminAccountChange({
    mutationFn: (data: ActionInput) => performAdminAccountAction({ data }),
    successMessage: content.success,
    onSuccess: onClose,
  })
  const defaultValues: ActionInput = {
    userId: account.userId,
    action,
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: adminAccountActionSchema },
    onSubmit: async ({ value }) => {
      onPendingChange(true)
      await change.submit(value)
      onPendingChange(false)
    },
  })
  const pending = useStore(form.store, (state) => state.isSubmitting)
  return (
    <>
      <DialogHeader className="items-center gap-3 pt-2 text-center">
        <span
          aria-hidden="true"
          className={cn(
            'flex size-12 items-center justify-center rounded-full',
            content.destructive
              ? 'bg-destructive/10 text-destructive'
              : 'bg-primary/10 text-primary',
          )}
        >
          <content.icon className="size-6" />
        </span>
        <DialogTitle className="text-card-title">{content.label}</DialogTitle>
        <DialogDescription className="text-balance">
          {content.description}
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/30 px-4 py-3">
        <span className="min-w-0 text-sm font-medium wrap-anywhere">
          {account.name}
        </span>
        {account.username ? (
          <span className="shrink-0 font-mono text-xs text-muted-foreground">
            {account.username}
          </span>
        ) : null}
      </div>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <form.Field name="reason">
          {(field) => (
            <AccountReasonField
              value={field.state.value}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
              errors={field.state.meta.errors}
              disabled={pending}
            />
          )}
        </form.Field>
        {change.error ? (
          <Alert variant="destructive">
            <AlertDescription>{change.error}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            depth="raised"
            disabled={pending}
            onClick={onClose}
          >
            გაუქმება
          </Button>
          <Button
            type="submit"
            depth="raised"
            variant={content.destructive ? 'destructive' : 'default'}
            disabled={pending}
            aria-busy={pending}
          >
            {pending ? (
              <Spinner data-icon="inline-start" aria-hidden="true" />
            ) : (
              <content.icon data-icon="inline-start" aria-hidden="true" />
            )}
            {content.confirm}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
