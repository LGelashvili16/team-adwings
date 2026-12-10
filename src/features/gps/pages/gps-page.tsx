import { useCallback, useState } from 'react'
import { IconBook2, IconPlus } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Sheet } from '#/components/ui/sheet'
import { GpsDeviceEditor } from '../components/gps-device-editor'
import { GpsDeviceSearch } from '../components/gps-device-search'
import { GpsMapView } from '../components/gps-map-view'
import { GpsSetupSheet } from '../components/gps-setup-sheet'
import type { GpsDeviceRow } from '../gps.queries'
import type { GpsSearch } from '../gps.schemas'

export function GpsPage({
  actorId,
  canManage,
  search,
  onSearch,
}: {
  actorId: string
  canManage: boolean
  search: GpsSearch
  onSearch: (search: GpsSearch, replace?: boolean) => void
}) {
  const [editing, setEditing] = useState<GpsDeviceRow | null | undefined>(
    undefined,
  )
  const [editorOpen, setEditorOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const edit = useCallback((device: GpsDeviceRow) => {
    setEditing(device)
    setEditorOpen(true)
  }, [])
  return (
    <div className="flex min-w-0 flex-col gap-section-gap">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-page-title">GPS მოწყობილობები</h1>
        {canManage && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              depth="raised"
              className="w-full sm:w-auto"
              onClick={() => setGuideOpen(true)}
            >
              <IconBook2 data-icon="inline-start" aria-hidden="true" />
              დაყენების ინსტრუქცია
            </Button>
            <Button
              depth="raised"
              className="w-full sm:w-auto"
              onClick={() => {
                setEditing(null)
                setEditorOpen(true)
              }}
            >
              <IconPlus data-icon="inline-start" aria-hidden="true" />{' '}
              მოწყობილობის დამატება
            </Button>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <GpsDeviceSearch search={search} onSearch={onSearch} />
        <GpsMapView
          actorId={actorId}
          canManage={canManage}
          q={search.q}
          onEdit={canManage ? edit : undefined}
        />
      </div>
      {canManage && (
        <Sheet open={guideOpen} onOpenChange={setGuideOpen}>
          <GpsSetupSheet />
        </Sheet>
      )}
      {canManage && (
        <Sheet
          open={editorOpen}
          onOpenChange={(open) => {
            if (!open && !saving) setEditorOpen(false)
          }}
          onOpenChangeComplete={(open) => {
            if (!open) setEditing(undefined)
          }}
        >
          {editing !== undefined && (
            <GpsDeviceEditor
              key={editing?.id ?? 'new'}
              device={editing}
              actorId={actorId}
              close={() => setEditorOpen(false)}
              onBusyChange={setSaving}
            />
          )}
        </Sheet>
      )}
    </div>
  )
}
