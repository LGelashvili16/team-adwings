import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkSchedulePage } from './work-schedule-page'

const read = vi.hoisted(() => vi.fn())
const saveLimit = vi.hoisted(() => vi.fn())
const saveGrace = vi.hoisted(() => vi.fn())
const readClosures = vi.hoisted(() => vi.fn())
const addClosures = vi.hoisted(() => vi.fn())
vi.mock('#/features/attendance/attendance.functions', () => ({
  readAttendanceSettings: vi.fn(async () => ({
    ok: true,
    value: {
      setting: {
        eveningCheckoutTime: '19:00',
        morningCheckoutTime: '10:00',
        checkoutAllowanceMinutes: 15,
        restPeriodEndTime: '20:00',
        lateStartGraceMinutes: 15,
        earlyStartGraceMinutes: 5,
        revision: 0,
      },
    },
  })),
  updateAttendanceAutoCheckout: saveLimit,
  updateAttendanceStartGrace: saveGrace,
}))
const notifications = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast: notifications }))
vi.mock('#/features/scheduling/scheduling.functions', () => ({
  getScheduleSettings: read,
  createScheduleVersion: vi.fn(),
}))
vi.mock('#/features/scheduling/company-non-working-days.functions', () => ({
  getCompanyNonWorkingDays: readClosures,
  addNonWorkingDays: addClosures,
  removeNonWorkingDay: vi.fn(),
}))
vi.mock('#/features/leave/day-off-allowance.functions', () => ({
  getDayOffSettings: vi.fn().mockResolvedValue({
    ok: true,
    value: { defaultDays: 3, resetYearly: true, revision: 0 },
  }),
  updateDayOffSettings: vi.fn(),
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
beforeEach(() => {
  read.mockReset()
  saveLimit.mockReset()
  saveLimit.mockResolvedValue({ ok: true, value: {} })
  notifications.success.mockReset()
  notifications.error.mockReset()
})

/** The settings tab holds several forms; scope each action to the form owning the field. */
function formOf(field: HTMLElement) {
  const form = field.closest('form')
  if (!form) throw new Error('Field is not inside a form')
  return form
}

describe('work schedule page states', () => {
  it('announces loading and hides decorative skeletons', () => {
    read.mockReturnValue(new Promise(() => {}))
    render(<WorkSchedulePage actorId="admin" />)
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    }
    expect(
      screen.getByRole('heading', { name: 'სამუშაო განრიგი' }),
    ).toBeVisible()
    expect(
      screen.getByRole('status', { name: 'განრიგი იტვირთება' }),
    ).toHaveAttribute('aria-busy', 'true')
    expect(
      screen.queryByRole('button', { name: 'განრიგის შენახვა' }),
    ).not.toBeInTheDocument()
  })
  it('shows a safe server error and a refresh action instead of a form', async () => {
    read.mockResolvedValue({
      ok: false,
      message: 'განრიგის ჩატვირთვა ვერ მოხერხდა.',
    })
    render(<WorkSchedulePage actorId="admin" />)
    expect(
      await screen.findByText('განრიგის ჩატვირთვა ვერ მოხერხდა.'),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'განრიგის შენახვა' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'მონაცემების განახლება' }),
    ).toBeEnabled()
    expect(notifications.error).not.toHaveBeenCalled()
    const user = userEvent.setup()
    await user.click(
      screen.getByRole('button', { name: 'მონაცემების განახლება' }),
    )
    expect(notifications.error).toHaveBeenCalledExactlyOnceWith(
      'განრიგის ჩატვირთვა ვერ მოხერხდა.',
    )
  })
  it('shows one settings group and preserves unsaved edits across tab changes', async () => {
    read.mockResolvedValue({
      ok: true,
      value: {
        current: null,
        latest: null,
        upcoming: [],
        hasMoreUpcoming: false,
        today: '2026-11-09',
        minimumEffectiveFrom: '2026-11-09',
        timezone: null,
      },
    })
    const user = userEvent.setup()
    render(<WorkSchedulePage actorId="admin" canConfigureLeave />)
    const reminder = await screen.findByRole('spinbutton', {
      name: 'შესვლის შეხსენება დაწყებამდე (წუთი)',
    })
    await user.clear(reminder)
    await user.type(reminder, '7')
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
    await user.click(screen.getByRole('tab', { name: 'Day off და შვებულება' }))
    expect(
      screen.queryByRole('button', { name: 'განრიგის შენახვა' }),
    ).not.toBeInTheDocument()
    const allowance = await screen.findByRole('spinbutton', {
      name: 'საწყისი ლიმიტი (დღე)',
    })
    await user.clear(allowance)
    await user.type(allowance, '6')
    await user.click(screen.getByRole('tab', { name: 'დასწრების წესები' }))
    const limitField = await screen.findByLabelText(
      /საღამოს გასვლა განრიგის გარეშე დღეს/,
    )
    expect(limitField).toBeVisible()
    expect(limitField).toHaveValue('19:00')
    expect(
      screen.getByRole('spinbutton', {
        name: /განრიგის დასრულების შემდეგ/,
      }),
    ).toHaveValue(15)
    expect(screen.getByLabelText(/დილის ავტომატური გასვლა/)).toHaveValue(
      '10:00',
    )
    expect(screen.getByLabelText(/დასვენების პერიოდის დასრულება/)).toHaveValue(
      '20:00',
    )
    expect(screen.queryByText('დასწრების განმხილველი')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('ცვლილების მიზეზი')).not.toBeInTheDocument()
    await user.click(
      within(formOf(limitField)).getByRole('button', { name: 'შენახვა' }),
    )
    await waitFor(() =>
      expect(saveLimit).toHaveBeenCalledWith({
        data: {
          eveningCheckoutTime: '19:00',
          morningCheckoutTime: '10:00',
          checkoutAllowanceMinutes: 15,
          restPeriodEndTime: '20:00',
          revision: 0,
        },
      }),
    )
    const lateGrace = screen.getByRole('spinbutton', {
      name: 'დაგვიანების დასაშვები ზღვარი (წუთი)',
    })
    expect(lateGrace).toHaveValue(15)
    expect(
      screen.getByRole('spinbutton', {
        name: 'ადრე მოსვლის დასაშვები ზღვარი (წუთი)',
      }),
    ).toHaveValue(5)
    const graceSave = within(formOf(lateGrace)).getByRole('button', {
      name: 'შენახვა',
    })
    await user.clear(lateGrace)
    await user.type(lateGrace, '61')
    await user.click(graceSave)
    expect(await screen.findByText('მაქსიმუმ 60 წუთი.')).toBeVisible()
    expect(saveGrace).not.toHaveBeenCalled()
    await user.clear(lateGrace)
    await user.type(lateGrace, '20')
    await user.click(graceSave)
    await waitFor(() =>
      expect(saveGrace).toHaveBeenCalledWith({
        data: {
          lateStartGraceMinutes: 20,
          earlyStartGraceMinutes: 5,
          revision: 0,
        },
      }),
    )
    expect(
      screen.queryByRole('button', { name: 'წესის შენახვა' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'განრიგი' }))
    expect(
      screen.getByRole('spinbutton', {
        name: 'შესვლის შეხსენება დაწყებამდე (წუთი)',
      }),
    ).toHaveValue(7)
    await user.click(screen.getByRole('tab', { name: 'Day off და შვებულება' }))
    expect(
      screen.getByRole('spinbutton', { name: 'საწყისი ლიმიტი (დღე)' }),
    ).toHaveValue(6)
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
  })
  it('lists company rest days and marks a new one', async () => {
    read.mockResolvedValue({
      ok: true,
      value: {
        current: null,
        latest: null,
        upcoming: [],
        hasMoreUpcoming: false,
        today: '2026-11-09',
        minimumEffectiveFrom: '2026-11-09',
        timezone: null,
      },
    })
    readClosures.mockResolvedValue({
      ok: true,
      value: {
        year: 2026,
        today: '2026-11-09',
        days: [
          {
            id: '019ab984-7000-7000-8000-000000000001',
            date: '2026-05-26',
            name: 'დამოუკიდებლობის დღე',
            addedByName: 'ნინო',
            removable: false,
          },
          {
            id: '019ab984-7000-7000-8000-000000000002',
            date: '2026-11-23',
            name: 'გიორგობა',
            addedByName: 'ნინო',
            removable: true,
          },
        ],
      },
    })
    addClosures.mockResolvedValue({ ok: true, value: { added: 0 } })
    const user = userEvent.setup()
    render(<WorkSchedulePage actorId="admin" />)
    await user.click(
      await screen.findByRole('tab', { name: 'დასვენების დღეები' }),
    )
    const list = await screen.findByRole('list', {
      name: '2026 წლის დასვენების დღეები',
    })
    expect(within(list).getByText('გასული')).toBeInTheDocument()
    expect(
      within(list).getByRole('button', { name: /გიორგობა: წაშლა/ }),
    ).toBeInTheDocument()
    expect(readClosures).toHaveBeenCalledWith({ data: { year: 2026 } })

    addClosures.mockResolvedValue({ ok: true, value: { added: 1 } })
    await user.click(screen.getByRole('button', { name: 'დამატება' }))
    const dialog = await screen.findByRole('dialog')
    // The form starts on the first free date; range picking is covered by the input's own test.
    expect(
      within(dialog).getByRole('button', { name: 'თარიღი ან პერიოდი' }),
    ).toHaveTextContent('10 ნოემბერი 2026')
    await user.type(
      within(dialog).getByRole('textbox', { name: 'დასახელება' }),
      'კომპანიის დასვენება',
    )
    await user.click(within(dialog).getByRole('button', { name: 'დამატება' }))
    await waitFor(() =>
      expect(addClosures).toHaveBeenCalledWith({
        data: {
          days: [{ date: '2026-11-10', name: 'კომპანიის დასვენება' }],
        },
      }),
    )
    expect(notifications.success).toHaveBeenCalledWith(
      'დასვენების დღე დაემატა.',
    )
  })

  it('shows an honest unconfigured state and editable initial schedule', async () => {
    read.mockResolvedValue({
      ok: true,
      value: {
        current: null,
        latest: null,
        upcoming: [],
        hasMoreUpcoming: false,
        today: '2026-11-04',
        minimumEffectiveFrom: '2026-11-04',
        timezone: null,
      },
    })
    render(<WorkSchedulePage actorId="admin" />)
    expect(
      await screen.findByText(
        'ამ დღისთვის მოქმედი განრიგი ჯერ არ არის განსაზღვრული.',
      ),
    ).toBeVisible()
    expect(
      screen.getByRole('combobox', { name: 'კომპანიის დროის სარტყელი' }),
    ).toHaveTextContent('თბილისი (UTC+04:00)')
    expect(
      screen.queryByRole('button', { name: 'მონაცემების განახლება' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'განრიგის შენახვა' }),
    ).toBeEnabled()
  })
})
