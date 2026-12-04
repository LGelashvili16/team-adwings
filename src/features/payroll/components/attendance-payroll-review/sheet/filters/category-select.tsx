import { IconFilter } from '@tabler/icons-react'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import {
  reviewSheetCategoryFilterSchema,
  reviewSheetCategoryLabels,
} from '../review-sheet.filters'
import type { ReviewSheetCategoryFilter } from '../review-sheet.filters'
import { REVIEW_SHEET_PILL_SELECT_CLASS } from './review-filter-styles'

export function CategorySelect({
  value,
  onChange,
}: {
  value: ReviewSheetCategoryFilter
  onChange: (category: ReviewSheetCategoryFilter) => void
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const parsed = reviewSheetCategoryFilterSchema.safeParse(next)
        if (parsed.success) onChange(parsed.data)
      }}
    >
      <SelectTrigger
        aria-label="ჩანაწერების ტიპი"
        className={REVIEW_SHEET_PILL_SELECT_CLASS}
      >
        <IconFilter
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <SelectValue>{reviewSheetCategoryLabels[value]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {reviewSheetCategoryFilterSchema.options.map((category) => (
            <SelectItem key={category} value={category}>
              {reviewSheetCategoryLabels[category]}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
