import { IconPencil, IconRepeat, IconTrash } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { cn } from '#/lib/utils'
import { formatAnnouncementDate } from '../announcements.format'
import type { AnnouncementListItem } from '../announcements.types'
import { BANNER_TONES } from './announcement-banner.presentation'

/** Delivery type badge; banners add their tone, plus the latest reminder and edit days when set. */
export function AnnouncementDeliveryCell({
  item,
}: {
  item: AnnouncementListItem
}) {
  const { banner, showOnLogin, remindedAt } = item
  return (
    <div className="flex flex-col items-start gap-1">
      {banner ? (
        <Badge variant="purple">
          <span
            aria-hidden="true"
            className={cn(
              'size-1.5 rounded-full',
              BANNER_TONES[banner.tone].swatch,
            )}
          />
          ბანერი
          <span className="sr-only">, {BANNER_TONES[banner.tone].label}</span>
        </Badge>
      ) : (
        <Badge variant={showOnLogin ? 'blue' : 'secondary'}>
          {showOnLogin ? 'მოდალი' : 'შეტყობინება'}
        </Badge>
      )}
      {remindedAt ? (
        <span className="text-caption whitespace-nowrap">
          ხელახლა: {formatAnnouncementDate(remindedAt)}
        </span>
      ) : null}
      {item.editedAt ? (
        <span className="text-caption whitespace-nowrap">
          რედაქტირებულია: {formatAnnouncementDate(item.editedAt)}
        </span>
      ) : null}
    </div>
  )
}

/** Manager row actions: edit, show a modal or active banner again, and delete for everyone. */
export function AnnouncementRowActions({
  item,
  deleting,
  reminding,
  onDelete,
  onRemind,
  onEdit,
}: {
  item: AnnouncementListItem
  deleting: boolean
  reminding: boolean
  onDelete: (item: AnnouncementListItem) => void
  onRemind?: (item: AnnouncementListItem) => void
  onEdit?: (item: AnnouncementListItem) => void
}) {
  return (
    <div className="flex justify-end gap-1">
      {onEdit ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary"
          disabled={deleting}
          aria-label={`რედაქტირება: ${item.title}`}
          title="რედაქტირება"
          onClick={() => onEdit(item)}
        >
          <IconPencil aria-hidden="true" />
        </Button>
      ) : null}
      {onRemind && item.remindable ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary"
          disabled={reminding || deleting}
          aria-busy={reminding}
          aria-label={`ხელახლა ჩვენება: ${item.title}`}
          title="ხელახლა ჩვენება"
          onClick={() => onRemind(item)}
        >
          {reminding ? (
            <Spinner aria-hidden="true" />
          ) : (
            <IconRepeat aria-hidden="true" />
          )}
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon-sm"
        className="rounded-lg text-muted-foreground hover:bg-destructive/12 hover:text-destructive"
        disabled={deleting}
        aria-busy={deleting}
        aria-label={`წაშლა: ${item.title}`}
        title="წაშლა"
        onClick={() => onDelete(item)}
      >
        {deleting ? (
          <Spinner aria-hidden="true" />
        ) : (
          <IconTrash aria-hidden="true" />
        )}
      </Button>
    </div>
  )
}
