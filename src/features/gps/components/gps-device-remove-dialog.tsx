import { useState } from 'react'
import { useServerFn } from '@tanstack/react-start'
import { useQueryClient } from '@tanstack/react-query'
import { IconAlertTriangle, IconTrash } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Spinner } from '#/components/ui/spinner'
import { deleteGpsDevice } from '../gps.functions'
import { gpsKey } from '../gps.queries'
import { gpsPositionRetentionMonths } from '../gps-retention'
import type { GpsDeviceRow } from '../gps.queries'

type RemoveFailure = Extract<
  Awaited<ReturnType<typeof deleteGpsDevice>>,
  { ok: false }
>

function failureMessage(failure: RemoveFailure) {
  switch (failure.reason) {
    case 'open_jobs':
      return `მოწყობილობა მიბმულია აქტიურ სამუშაოებზე (${failure.openJobs}). ჯერ ამ სამუშაოებზე შეცვალეთ ან მოხსენით GPS მოწყობილობა.`
    case 'in_zone':
      return 'მოწყობილობა ახლა სამუშაოს ზონაშია და დრო ითვლება. წაშალეთ ზონიდან გასვლის შემდეგ.'
    case 'changed':
      return 'მოწყობილობის მონაცემები შეიცვალა. დახურეთ ფანჯარა და სცადეთ ხელახლა.'
  }
}

/** Confirmation content; the page owns the dialog so it stays mounted through its closing transition. */
export function GpsDeviceRemoveDialog({
  device,
  actorId,
  close,
  onBusyChange,
}: {
  device: GpsDeviceRow
  actorId: string
  close: () => void
  onBusyChange: (busy: boolean) => void
}) {
  const client = useQueryClient()
  const remove = useServerFn(deleteGpsDevice)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    setError('')
    setPending(true)
    onBusyChange(true)
    try {
      const result = await remove({
        data: { id: device.id, version: device.version },
      })
      void client.invalidateQueries({ queryKey: gpsKey(actorId) })
      if (!result.ok) {
        const message = failureMessage(result)
        setError(message)
        toast.error(message)
        return
      }
      toast.success('მოწყობილობა წაიშალა.')
      close()
    } catch {
      const message = 'წაშლა ვერ მოხერხდა. სცადეთ ხელახლა.'
      setError(message)
      toast.error(message)
    } finally {
      setPending(false)
      onBusyChange(false)
    }
  }

  return (
    <DialogContent className="sm:max-w-md" showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>მოწყობილობის წაშლა</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          „{device.name}“ (ID: {device.reportedId}) გაქრება სიიდან და რუკიდან და
          მისი მდებარეობა აღარ ჩაიწერება.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
        <li>
          მარშრუტის წერტილები ავტომატურად წაიშლება ჩაწერიდან{' '}
          {gpsPositionRetentionMonths} თვის შემდეგ.
        </li>
        <li>
          სამუშაო ზონებში ვიზიტები, GPS გზა და ხელფასისთვის დათვლილი დრო
          შენარჩუნდება.
        </li>
        <li>
          იმავე იდენტიფიკატორით ხელახლა დამატებისას მოწყობილობა აღდგება
          შემორჩენილ ისტორიასთან ერთად.
        </li>
      </ul>
      {error && (
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <DialogClose
          render={
            <Button
              type="button"
              variant="outline"
              depth="raised"
              disabled={pending}
            />
          }
        >
          გაუქმება
        </DialogClose>
        <Button
          type="button"
          variant="destructive"
          depth="raised"
          disabled={pending}
          aria-busy={pending}
          onClick={() => void confirm()}
        >
          {pending ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <IconTrash data-icon="inline-start" aria-hidden="true" />
          )}
          წაშლა
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
