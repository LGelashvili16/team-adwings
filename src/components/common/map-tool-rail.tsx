import { useState } from 'react'
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { MapControls } from '#/components/ui/map'
import { cn } from '#/lib/utils'
import type { ReactNode } from 'react'

/**
 * Collapsible tool column in a map's top-right corner, ending with the zoom controls. It slides
 * off the right edge when closed so the map stays unobstructed; only its toggle remains.
 * Render inside a `Map`.
 */
export function MapToolRail({
  id,
  children,
}: {
  /** DOM id of the tool card, referenced by the toggle's `aria-controls`. */
  id: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div
      className={cn(
        'absolute top-3 right-3 z-20 transition-transform duration-200 ease-out motion-reduce:transition-none md:top-4 md:right-4',
        !open &&
          'translate-x-[calc(100%+0.75rem)] md:translate-x-[calc(100%+1rem)]',
      )}
    >
      <Button
        type="button"
        variant="outline-solid"
        depth="raised"
        size="icon"
        className="absolute top-0 -left-10"
        aria-label={
          open ? 'რუკის ხელსაწყოების დამალვა' : 'რუკის ხელსაწყოების ჩვენება'
        }
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? (
          <IconChevronRight aria-hidden="true" />
        ) : (
          <IconChevronLeft aria-hidden="true" />
        )}
      </Button>
      <Card
        id={id}
        inert={!open}
        aria-hidden={!open || undefined}
        size="sm"
        className="gap-0 py-2"
      >
        <CardContent className="grid grid-cols-2 gap-1.5 px-2 sm:flex sm:flex-col sm:gap-control-gap">
          {children}
          <MapControls
            inline
            className="col-span-2 grid grid-cols-2 gap-1.5 border-t border-border/60 pt-1.5 sm:flex sm:flex-col sm:gap-control-gap sm:border-0 sm:pt-0"
          />
        </CardContent>
      </Card>
    </div>
  )
}
