import { Link } from '@tanstack/react-router'
import {
  IconDotsVertical,
  IconHistory,
  IconPencil,
  IconTrash,
} from '@tabler/icons-react'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { useListLinkState } from '#/hooks/use-list-return'
import { cn } from '#/lib/utils'

/**
 * Only the icon shows, without a border or background. The invisible
 * pseudo-element keeps a comfortable tap area around the small icon.
 */
const bareIcon =
  'relative text-muted-foreground after:absolute after:-inset-x-0.5 after:-inset-y-1 hover:bg-transparent hover:text-foreground aria-expanded:bg-transparent aria-expanded:text-foreground dark:hover:bg-transparent [&_svg]:size-4.5!'

/** Compact corner actions of a tracker card: route history and management menu. */
export function GpsDeviceActions({
  deviceId,
  name,
  onEdit,
  onRemove,
  className,
}: {
  deviceId: string
  name: string
  onEdit?: () => void
  onRemove?: () => void
  className?: string
}) {
  const listState = useListLinkState()
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <Link
        to="/manage/gps/$deviceId"
        params={{ deviceId }}
        search={{}}
        state={listState}
        data-slot="button"
        aria-label={`${name}: ისტორია`}
        title="ისტორია"
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          bareIcon,
        )}
      >
        <IconHistory aria-hidden="true" />
      </Link>
      {onEdit || onRemove ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className={bareIcon}
                aria-label={`${name}: მოქმედებები`}
                title="მოქმედებები"
              />
            }
          >
            <IconDotsVertical aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-max min-w-44">
            {onEdit ? (
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={onEdit}>
                  <IconPencil aria-hidden="true" />
                  რედაქტირება
                </DropdownMenuItem>
              </DropdownMenuGroup>
            ) : null}
            {onEdit && onRemove ? <DropdownMenuSeparator /> : null}
            {onRemove ? (
              <DropdownMenuGroup>
                <DropdownMenuItem variant="destructive" onClick={onRemove}>
                  <IconTrash aria-hidden="true" />
                  წაშლა
                </DropdownMenuItem>
              </DropdownMenuGroup>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}
