import { AccountDirectorySearch } from '#/components/common/account-directory-search'
import { PILL_FILTER_SELECT_CLASS } from '#/components/common/filter-reset-button'
import { Field } from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { roleLabels, roleSchema } from '#/lib/authorization/permissions'
import type { AdminAccountSearch } from '../admin-access.schemas'

const roleChoices = [
  { value: 'all', label: 'ყველა როლი' },
  ...roleSchema.options.map((role) => ({
    value: role,
    label: roleLabels[role],
  })),
]

export function AdminAccountsFilters({
  search,
  onChange,
}: {
  search: AdminAccountSearch
  onChange: (search: AdminAccountSearch, replace: boolean) => void
}) {
  return (
    <AccountDirectorySearch
      pill
      searchLabel="მომხმარებლის ძიება"
      search={search}
      onChange={onChange}
      hasExtraFilters={search.role !== undefined}
      onReset={() =>
        onChange(
          {
            ...search,
            q: undefined,
            state: undefined,
            role: undefined,
            page: 1,
          },
          false,
        )
      }
      extraFilters={
        <Field className="w-full md:w-auto">
          <Select
            items={roleChoices}
            value={search.role ?? 'all'}
            onValueChange={(value) => {
              const role = roleSchema.safeParse(value)
              onChange(
                {
                  ...search,
                  role: role.success ? role.data : undefined,
                  page: 1,
                },
                false,
              )
            }}
          >
            <SelectTrigger
              aria-label="როლი"
              className={PILL_FILTER_SELECT_CLASS}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {roleChoices.map((role) => (
                  <SelectItem key={role.value} value={role.value}>
                    {role.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      }
    />
  )
}
