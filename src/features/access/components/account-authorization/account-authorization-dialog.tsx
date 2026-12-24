import { useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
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
import { parseRoles } from '#/lib/authorization/permissions'
import { accountInitials } from '../../access.presentation'
import { compareAuthorization } from '../../account-authorization.rules'
import { saveAccountAuthorization } from '../../admin-access.functions'
import { updateAccountAuthorizationSchema } from '../../admin-access.schemas'
import { useAdminAccountChange } from '../../hooks/use-admin-account-change'
import { AccountReasonField } from '../account-reason-field'
import { PermissionChoices } from './permission-choices'
import { RoleChoiceCards } from './role-choice-cards'
import type { AdminAccount } from '../../admin-access.types'
import type { z } from 'zod'

/** Roles and individual permissions of one account, with the effect shown before saving. */
export function AccountAuthorizationDialog({
  account,
  owner,
  returnFocus = null,
  onClose,
}: {
  account: AdminAccount
  owner: boolean
  /** Receives focus after closing; the menu item that opened the dialog is gone by then. */
  returnFocus?: HTMLElement | null
  /** Called after the closing transition, so the dialog keeps its content until then. */
  onClose: () => void
}) {
  const [open, setOpen] = useState(true)
  const change = useAdminAccountChange({
    mutationFn: (data: z.infer<typeof updateAccountAuthorizationSchema>) =>
      saveAccountAuthorization({ data }),
    successMessage: 'როლები და უფლებები შენახულია.',
    onSuccess: () => setOpen(false),
  })
  const stored = {
    roles: parseRoles(account.roles),
    permissionOverrides: account.permissionOverrides,
  }
  const form = useForm({
    defaultValues: {
      userId: account.userId,
      ...stored,
      expectedRoles: account.roles,
      expectedOverrides: account.permissionOverrides,
      reason: '',
    },
    validators: { onSubmit: updateAccountAuthorizationSchema },
    onSubmit: ({ value }) => change.submit(value),
  })
  const pending = useStore(form.store, (state) => state.isSubmitting)
  const roles = useStore(form.store, (state) => state.values.roles)
  const permissionOverrides = useStore(
    form.store,
    (state) => state.values.permissionOverrides,
  )
  const { changed, gained, lost } = compareAuthorization(stored, {
    roles,
    permissionOverrides,
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) setOpen(false)
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        finalFocus={() => (returnFocus?.isConnected ? returnFocus : true)}
        className="flex max-h-[min(92dvh,56rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-popover sm:max-w-3xl"
        showCloseButton={!pending}
      >
        <DialogHeader className="flex-row items-center gap-3 border-b px-4 py-3.5 pr-12 md:px-6">
          <Avatar aria-hidden="true" size="lg">
            <AvatarFallback>{accountInitials(account.name)}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle className="text-card-title wrap-anywhere">
              {account.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              როლები და უფლებები
            </DialogDescription>
          </div>
        </DialogHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          {/* Positioned so visually hidden inputs stay inside this scroll area and cannot shift the dialog. */}
          <div className="app-scrollbar relative flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-5 md:px-6">
            <form.Field name="roles">
              {(field) => (
                <RoleChoiceCards
                  value={field.state.value}
                  onChange={field.handleChange}
                  canAssignOwner={owner}
                  disabled={pending}
                  errors={field.state.meta.errors}
                />
              )}
            </form.Field>
            <form.Field name="permissionOverrides">
              {(field) => (
                <PermissionChoices
                  authorization={{
                    roles,
                    permissionOverrides: field.state.value,
                  }}
                  onChange={field.handleChange}
                  disabled={pending}
                  errors={field.state.meta.errors}
                />
              )}
            </form.Field>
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
          </div>
          <DialogFooter className="mx-0 mb-0 shrink-0 flex-col gap-3 rounded-b-2xl px-4 py-3.5 sm:items-center sm:justify-between md:px-6">
            <div
              role="status"
              className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs text-muted-foreground"
            >
              {changed ? (
                <>
                  <span className="text-sm font-medium text-foreground tabular-nums">
                    {gained.length || lost.length
                      ? [
                          gained.length
                            ? `ემატება ${gained.length} უფლება`
                            : null,
                          lost.length ? `აკლდება ${lost.length} უფლება` : null,
                        ]
                          .filter(Boolean)
                          .join(', ')
                      : 'უფლებები იგივე რჩება'}
                  </span>
                  <span className="text-pretty">
                    შენახვისას ეს ადამიანი ყველა მოწყობილობიდან გამოვა, გაცემული
                    კოდები კი გაუქმდება.
                  </span>
                </>
              ) : (
                <span>ცვლილება ჯერ არ არის.</span>
              )}
            </div>
            <div className="flex shrink-0 gap-2 *:flex-1 sm:*:flex-none">
              <Button
                type="button"
                variant="outline"
                depth="raised"
                disabled={pending}
                onClick={() => setOpen(false)}
              >
                გაუქმება
              </Button>
              <Button
                type="submit"
                disabled={pending || !changed}
                aria-busy={pending}
              >
                {pending ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : null}
                შენახვა
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
