import { IconRotate } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'

/** Shown when the month itself has no reviewable items or worked days. */
export function NoMonthEntries() {
  return (
    <Empty className="rounded-xl border border-dashed py-10">
      <EmptyHeader>
        <EmptyTitle>
          ამ თვეში დასწრებით გამოთვლილი ან გადასამოწმებელი ჩანაწერები არ არის
        </EmptyTitle>
      </EmptyHeader>
    </Empty>
  )
}

/** Shown when the month has entries but the active filters hide all of them. */
export function NoFilteredEntries({ onReset }: { onReset: () => void }) {
  return (
    <Empty className="rounded-xl border border-dashed py-10">
      <EmptyHeader>
        <EmptyTitle>არჩეული ფილტრებით ჩანაწერები არ მოიძებნა</EmptyTitle>
        <EmptyContent>
          <Button
            type="button"
            variant="outline"
            depth="raised"
            size="sm"
            onClick={onReset}
          >
            <IconRotate data-icon="inline-start" aria-hidden="true" />
            ფილტრების გასუფთავება
          </Button>
        </EmptyContent>
      </EmptyHeader>
    </Empty>
  )
}
