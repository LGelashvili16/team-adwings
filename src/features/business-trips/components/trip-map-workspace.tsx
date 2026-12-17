import { useRef } from 'react'
import { IconMap } from '@tabler/icons-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import type { ReactNode } from 'react'

/**
 * The trip map with the route editor beside it. On the page they stack; opened, they move into a
 * dialog that covers almost the whole screen, the map large on the left and the route editor in a
 * side column, as on the jobs map. The page keeps a placeholder where the map was, so nothing
 * below jumps, and focus returns there when the dialog closes.
 */
export function TripMapWorkspace({
  expanded,
  onExpandedChange,
  map,
  children,
}: {
  expanded: boolean
  onExpandedChange: (expanded: boolean) => void
  map: ReactNode
  /** The place panel, start row and stops: below the map, or beside it when opened. */
  children: ReactNode
}) {
  const inline = useRef<HTMLDivElement>(null)
  return (
    <Dialog open={expanded} onOpenChange={onExpandedChange}>
      <div
        ref={inline}
        tabIndex={-1}
        className="flex min-w-0 flex-col gap-group-gap rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {expanded ? (
          <div className="flex h-72 flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/30 text-caption md:h-80 xl:h-96">
            <IconMap className="size-icon-lg" aria-hidden="true" />
            რუკა გაშლილია
          </div>
        ) : (
          <>
            {map}
            {children}
          </>
        )}
      </div>
      {expanded ? (
        <DialogContent
          className="flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-3 rounded-2xl p-3 sm:max-w-none"
          finalFocus={() => inline.current ?? false}
        >
          <DialogHeader className="pr-10">
            <DialogTitle className="text-card-title">
              მივლინების მარშრუტი
            </DialogTitle>
            <DialogDescription className="sr-only">
              გაშლილი რუკა, ადგილების ძიება და მარშრუტის მართვა.
            </DialogDescription>
          </DialogHeader>
          <div className="grid min-h-0 flex-1 grid-rows-[minmax(20rem,1fr)_auto] gap-group-gap overflow-y-auto lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-1">
            <div className="min-h-0 min-w-0">{map}</div>
            <aside
              aria-label="მარშრუტის ადგილები"
              className="app-scrollbar flex min-w-0 flex-col gap-group-gap lg:overflow-y-auto"
            >
              {children}
            </aside>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
