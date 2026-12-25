import {
  IconCalendarTime,
  IconDevicesOff,
  IconHistory,
  IconKey,
  IconLockOpen,
  IconMapPin,
  IconPencil,
  IconShieldCog,
  IconUserCheck,
  IconUserMinus,
  IconUserOff,
  IconUserPlus,
} from '@tabler/icons-react'
import { parseRoles, roleLabels } from '#/lib/authorization/permissions'
import type { AccountHistoryEntry } from './admin-access.types'

type EventStyle = {
  label: string
  icon: typeof IconHistory
  /** Colored in the list: the change took access away. */
  removesAccess?: boolean
}

const accountEvents: Partial<Record<string, EventStyle>> = {
  'account.authorization_updated': {
    label: 'როლები და უფლებები შეიცვალა',
    icon: IconShieldCog,
  },
  'account.role_updated': { label: 'როლები შეიცვალა', icon: IconShieldCog },
  'account.roles_consolidated': {
    label: 'გაუქმებული როლი შეიცვალა',
    icon: IconShieldCog,
  },
  'account.suspend': {
    label: 'წვდომა შეჩერდა',
    icon: IconUserOff,
    removesAccess: true,
  },
  'account.restore': { label: 'წვდომა აღდგა', icon: IconLockOpen },
  'account.revoke_sessions': {
    label: 'ყველა მოწყობილობიდან გამოვიდა',
    icon: IconDevicesOff,
  },
  'account.issue_activation': {
    label: 'გააქტიურების კოდი გაიცა',
    icon: IconKey,
  },
  'account.issue_reset': {
    label: 'პაროლის აღდგენის კოდი გაიცა',
    icon: IconKey,
  },
  'account.activated': { label: 'ანგარიში გააქტიურდა', icon: IconUserCheck },
  'account.password_reset': { label: 'პაროლი შეიცვალა', icon: IconKey },
  'account.operator_recovery': {
    label: 'მფლობელის წვდომა სერვერიდან აღდგა',
    icon: IconKey,
  },
  'account.employment_end_scheduled': {
    label: 'დასაქმების დასრულება დაიგეგმა',
    icon: IconUserMinus,
  },
  'account.employment_ended': {
    label: 'დასაქმება დასრულდა',
    icon: IconUserMinus,
    removesAccess: true,
  },
  'account.details_updated': {
    label: 'პირადი მონაცემები განახლდა',
    icon: IconPencil,
  },
  'account.username_updated': {
    label: 'მომხმარებლის სახელი შეიცვალა',
    icon: IconPencil,
  },
  'account.schedule_updated': {
    label: 'სამუშაო განრიგი შეიცვალა',
    icon: IconCalendarTime,
  },
  'account.recurring_work_location_updated': {
    label: 'ყოველკვირეული სამუშაო ადგილი შეიცვალა',
    icon: IconMapPin,
  },
  'account.dated_work_location_updated': {
    label: 'ერთი დღის სამუშაო ადგილი შეიცვალა',
    icon: IconMapPin,
  },
}

// The roles given at creation are stored in the action itself, not in the description.
const provisionedPrefix = 'account.provisioned.'

// Fixed audit descriptions that only repeat the event's title, so the list leaves them out.
const repeatedDescriptions = new Set([
  'თანამშრომლის ანგარიშის შექმნა.',
  'თანამშრომლის მონაცემების განახლება.',
  'თანამშრომლის მომხმარებლის სახელის განახლება.',
  'თანამშრომლის როლების განახლება.',
  'თანამშრომლის სამუშაო განრიგის განახლება.',
])
const weekdays = [
  'ორშაბათი',
  'სამშაბათი',
  'ოთხშაბათი',
  'ხუთშაბათი',
  'პარასკევი',
  'შაბათი',
  'კვირა',
]
/** Stored text, with numbered weekdays written out. */
const readableReason = (reason: string) =>
  repeatedDescriptions.has(reason)
    ? ''
    : reason.replace(
        / \(ორშაბათი = 1\): ([1-7](?:, [1-7])*)/,
        (_, days: string) =>
          `: ${days
            .split(', ')
            .map((day) => weekdays[Number(day) - 1])
            .join(', ')}`,
      )

/** Georgian title, icon and details of one audit entry; unknown actions stay readable. */
export function describeAccountEvent(
  entry: Pick<AccountHistoryEntry, 'action' | 'reason'>,
): EventStyle & { detail: string } {
  const reason = readableReason(entry.reason)
  if (entry.action.startsWith(provisionedPrefix)) {
    const roles = parseRoles(entry.action.slice(provisionedPrefix.length))
    return {
      label: 'ანგარიში შეიქმნა',
      icon: IconUserPlus,
      detail: [
        reason,
        roles.length
          ? `როლები: ${roles.map((role) => roleLabels[role]).join(', ')}.`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    }
  }
  const event = accountEvents[entry.action] ?? {
    label: 'ანგარიშის ცვლილება',
    icon: IconHistory,
  }
  return { ...event, detail: reason }
}
