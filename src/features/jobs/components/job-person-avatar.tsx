import { IconCheck } from '@tabler/icons-react'
import { Avatar, AvatarBadge, AvatarFallback } from '#/components/ui/avatar'
import { accountInitials } from '#/features/access/access.presentation'
import { cn } from '#/lib/utils'

/** Decorative crew avatar; an added person gets an accent tint and a check mark. */
export function JobPersonAvatar({
  name,
  added = false,
}: {
  name: string
  added?: boolean
}) {
  return (
    <Avatar aria-hidden="true">
      <AvatarFallback
        className={cn(
          'text-xs font-medium transition-colors',
          added && 'bg-primary text-primary-foreground',
        )}
      >
        {accountInitials(name)}
      </AvatarFallback>
      {added ? (
        <AvatarBadge className="bg-badge-green text-badge-green-foreground">
          <IconCheck stroke={3} />
        </AvatarBadge>
      ) : null}
    </Avatar>
  )
}
