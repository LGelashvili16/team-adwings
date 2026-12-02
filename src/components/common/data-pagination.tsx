import { useId } from 'react'
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '#/components/ui/pagination'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import type { ReactElement } from 'react'

export function DataPagination({
  page,
  total,
  pageSize,
  renderLink,
  label,
  pageSizeOptions,
  onPageSizeChange,
}: {
  page: number
  total: number
  pageSize: number
  renderLink: (page: number) => ReactElement
  label?: string
  pageSizeOptions?: ReadonlyArray<number>
  onPageSizeChange?: (pageSize: number) => void
}) {
  const pageSizeLabelId = useId()
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const visible = [...new Set([1, page - 1, page, page + 1, pages])]
    .filter((value) => value >= 1 && value <= pages)
    .sort((a, b) => a - b)
  const pageSizeItems = pageSizeOptions?.map((value) => ({
    value: String(value),
    label: String(value),
  }))
  return (
    <div className="flex flex-wrap items-center justify-between gap-group-gap">
      <p
        className="text-caption tabular-nums md:text-sm"
        aria-live="polite"
      >
        სულ: {total}. გვერდი {page} / {pages}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {pageSizeItems?.length && onPageSizeChange ? (
          <div className="flex items-center gap-control-gap">
            <span
              id={pageSizeLabelId}
              className="text-caption whitespace-nowrap md:text-sm"
            >
              გვერდზე:
            </span>
            <Select
              items={pageSizeItems}
              value={String(pageSize)}
              onValueChange={(value) => {
                const next = Number(value)
                if (pageSizeOptions?.includes(next)) onPageSizeChange(next)
              }}
            >
              <SelectTrigger
                aria-labelledby={pageSizeLabelId}
                className="w-[4.75rem] tabular-nums dark:shadow-control-raised dark:active:shadow-control-pressed"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end" className="min-w-24">
                <SelectGroup>
                  {pageSizeItems.map((option) => (
                    <SelectItem
                      key={option.value}
                      value={option.value}
                      className="tabular-nums"
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <Pagination aria-label={label ?? 'გვერდები'}>
          <PaginationContent>
            <PaginationItem>
              {page > 1 ? (
                <PaginationPrevious render={renderLink(page - 1)} />
              ) : (
                <PaginationPrevious
                  role="link"
                  aria-disabled="true"
                  tabIndex={-1}
                />
              )}
            </PaginationItem>
            {visible.map((value, index) => (
              <PaginationItem key={value} className="flex items-center gap-1">
                {index > 0 && value - visible[index - 1] > 1 ? (
                  <PaginationEllipsis />
                ) : null}
                <PaginationLink
                  isActive={value === page}
                  aria-label={`გვერდი ${value}`}
                  render={renderLink(value)}
                >
                  {value}
                </PaginationLink>
              </PaginationItem>
            ))}
            <PaginationItem>
              {page < pages ? (
                <PaginationNext render={renderLink(page + 1)} />
              ) : (
                <PaginationNext
                  role="link"
                  aria-disabled="true"
                  tabIndex={-1}
                />
              )}
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    </div>
  )
}
