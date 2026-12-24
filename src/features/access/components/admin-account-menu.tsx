import { useRef } from 'react'
import { Link } from '@tanstack/react-router'
import {
  IconDots,
  IconDevicesOff,
  IconHistory,
  IconShieldCog,
  IconUser,
} from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { hasEveryPermission, parseRoles } from '#/lib/authorization/permissions'
import { adminActions } from './admin-account-dialog'
import type { AdminAccountAction } from './admin-account-dialog'
import type { Actor } from '#/lib/authorization/actor'
import type { AdminAccount } from '../admin-access.types'

/** What a row menu can open: a confirmed action, the access editor or the change history. */
export type AdminAccountView = AdminAccountAction | 'authorization' | 'history'

/** Interface guidance only: the server checks the same rules against the stored account. */
function lockReason(account: AdminAccount, actor: Actor) {
  if (account.userId === actor.id) return 'საკუთარ წვდომას თავად ვერ შეცვლით.'
  if (
    parseRoles(account.roles).includes('owner') &&
    !actor.roles.includes('owner')
  )
    return 'მფლობელის წვდომას მხოლოდ მფლობელი ცვლის.'
  return null
}

export function AdminAccountMenu({
  account,
  actor,
  onAction,
}: {
  account: AdminAccount
  actor: Actor
  /** `trigger` is the row's menu button, where focus returns after the dialog closes. */
  onAction: (view: AdminAccountView, trigger: HTMLElement | null) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const locked = lockReason(account, actor)
  const action = account.state === 'suspended' ? 'restore' : 'suspend'
  const ActionIcon = adminActions[action].icon
  const former = account.employmentStatus === 'inactive'
  const note =
    locked ??
    (action === 'restore' && former
      ? 'ყოფილი თანამშრომლის წვდომა ვერ აღდგება.'
      : null)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={trigger}
        render={
          <Button
            size="icon-sm"
            variant="outline"
            depth="raised"
            aria-label={`${account.name}: მოქმედებები`}
          />
        }
      >
        <IconDots aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-max max-w-[calc(100vw-2rem)] min-w-60"
      >
        <DropdownMenuGroup>
          {note ? (
            <DropdownMenuLabel className="text-pretty">
              {note}
            </DropdownMenuLabel>
          ) : null}
          <DropdownMenuItem
            disabled={
              locked !== null || !hasEveryPermission(actor, ['roles.manage'])
            }
            onClick={() => onAction('authorization', trigger.current)}
          >
            <IconShieldCog aria-hidden="true" />
            როლები და უფლებები
          </DropdownMenuItem>
          {/* Reading is safe for every account, so protected rows keep it. */}
          <DropdownMenuItem
            onClick={() => onAction('history', trigger.current)}
          >
            <IconHistory aria-hidden="true" />
            ცვლილებების ისტორია
          </DropdownMenuItem>
          {account.employmentStatus !== null &&
          hasEveryPermission(actor, ['manage.access', 'employees.manage']) ? (
            <DropdownMenuItem
              render={
                <Link
                  to="/manage/employees/$employeeId"
                  params={{ employeeId: account.userId }}
                />
              }
            >
              <IconUser aria-hidden="true" />
              თანამშრომლის პროფილი
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem
            disabled={locked !== null}
            onClick={() => onAction('revoke_sessions', trigger.current)}
          >
            <IconDevicesOff aria-hidden="true" />
            {adminActions.revoke_sessions.label}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant={action === 'suspend' ? 'destructive' : 'default'}
            disabled={locked !== null || (action === 'restore' && former)}
            onClick={() => onAction(action, trigger.current)}
          >
            <ActionIcon aria-hidden="true" />
            {adminActions[action].label}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
