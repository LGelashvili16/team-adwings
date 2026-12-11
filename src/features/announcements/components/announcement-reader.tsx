import { useQuery } from '@tanstack/react-query'
import { announcementDetailQuery } from '../announcements.queries'
import { AnnouncementDialog } from './announcement-dialog'
import type { AnnouncementPreview } from './announcement-dialog'

/** Loads one announcement and shows it in the reader window, with a preview while loading. */
export function AnnouncementReader({
  id,
  preview,
  actorId,
  onClose,
}: {
  id: string
  preview?: AnnouncementPreview
  actorId: string
  onClose: () => void
}) {
  const query = useQuery(announcementDetailQuery(actorId, id))
  return (
    <AnnouncementDialog
      value={query.data}
      preview={preview}
      loading={query.isPending}
      error={query.isError || (!query.isPending && !query.data)}
      actorId={actorId}
      onClose={onClose}
    />
  )
}
