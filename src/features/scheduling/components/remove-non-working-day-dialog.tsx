import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconTrash } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Spinner } from '#/components/ui/spinner'
import { formatGeorgianDate } from '#/lib/date-format'
import { removeNonWorkingDay } from '../company-non-working-days.functions'
import { companyNonWorkingDaysKey } from '../company-non-working-days.queries'
import type { CompanyNonWorkingDay } from '../company-non-working-days.types'

/** Turns a future company rest day back into an ordinary day after confirmation. */
export function RemoveNonWorkingDayDialog({
  actorId,
  day,
}: {
  actorId: string
  day: CompanyNonWorkingDay
}) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const mutation = useMutation({
    mutationFn: () => removeNonWorkingDay({ data: { id: day.id } }),
    retry: false,
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      setOpen(false)
      await client.invalidateQueries({
        queryKey: companyNonWorkingDaysKey(actorId),
      })
      toast.success('დასვენების დღე წაიშალა.')
    },
    onError: () => toast.error('დასვენების დღე ვერ წაიშალა. სცადეთ ხელახლა.'),
  })
  const pending = mutation.isPending
  const label = `${formatGeorgianDate(day.date)}, ${day.name}`

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) setOpen(next)
      }}
    >
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        onClick={() => setOpen(true)}
        aria-label={`${label}: წაშლა`}
      >
        <IconTrash aria-hidden="true" />
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>დასვენების დღის წაშლა</DialogTitle>
          <DialogDescription>
            {label} ისევ ჩვეულებრივი დღე გახდება და თითოეულ თანამშრომელს
            საკუთარი განრიგი ექნება.
          </DialogDescription>
        </DialogHeader>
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
            დახურვა
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            depth="raised"
            disabled={pending}
            aria-busy={pending}
            onClick={() => mutation.mutate()}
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
    </Dialog>
  )
}
