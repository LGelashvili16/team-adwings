const stateLabels: Record<string, string> = {
  invited: 'გასააქტიურებელი',
  active: 'აქტიური',
  suspended: 'შეჩერებული',
}

export function accountInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toLocaleUpperCase('ka')
}

/**
 * Inactive employment overrides the login state because it blocks login on its own. A login
 * without an employee record has a null employment status and shows its login state.
 */
export function accountStatus(record: {
  state: string
  employmentStatus: string | null
}) {
  if (record.employmentStatus !== null && record.employmentStatus !== 'active')
    return { label: 'ყოფილი თანამშრომელი', variant: 'secondary' as const }
  return {
    label: stateLabels[record.state] ?? 'მიუწვდომელი',
    variant:
      record.state === 'suspended'
        ? ('orange' as const)
        : record.state === 'active'
          ? ('green' as const)
          : ('secondary' as const),
  }
}
