import {
  QueryClient,
  QueryClientProvider,
  focusManager,
} from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttendanceOverview } from './attendance-overview'
import { AttendanceClock, ClockTimer } from './attendance-clock'
import { ChartStatFlow } from '#/components/charts/chart-stat-flow'
import { FinishWorkConfirmation } from './finish-work-confirmation'
import { DailyGoalWidget } from './daily-goal-widget'
import { AttendanceWeeklyWidget } from './attendance-weekly-widget'
import { ModalProvider } from '#/providers/modal-provider'
import {
  attendanceStatus,
  formatAttendanceDate,
} from '../attendance.presentation'
import type { AttendanceOverview as Overview } from '../attendance.types'
import type { ReactNode } from 'react'
import { ClockVerificationError } from '#/features/attendance-security/verify-clock'

const calls = vi.hoisted(() => ({
  read: vi.fn(),
  start: vi.fn(),
  finish: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  verify: vi.fn(),
  deviceStatus: vi.fn(),
  requestDevice: vi.fn(),
  automatic: vi.fn(),
  register: vi.fn(),
  enroll: vi.fn(),
  finishEnrollment: vi.fn(),
  trip: vi.fn(),
  realtime: new Map<string, Set<(data: unknown) => void>>(),
}))
function emitRealtime(topic: string, data: unknown) {
  for (const listener of calls.realtime.get(topic) ?? []) listener(data)
}
// The dashboard's weekly card links to the attendance page.
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))
vi.mock('#/hooks/use-realtime-events', () => ({
  useRealtimeEvents: (topic: string, onEvent: (data: unknown) => void) => {
    useEffect(() => {
      let listeners = calls.realtime.get(topic)
      if (!listeners) {
        listeners = new Set()
        calls.realtime.set(topic, listeners)
      }
      listeners.add(onEvent)
      return () => {
        listeners.delete(onEvent)
      }
    }, [topic, onEvent])
  },
}))
vi.mock('#/features/attendance-security/attendance-security.functions', () => ({
  readAttendanceDeviceStatus: calls.deviceStatus,
  registerAutomaticAttendanceDevice: calls.automatic,
  requestAttendanceDevice: calls.requestDevice,
  registerAttendancePasskey: calls.register,
  verifyAttendanceRegistration: calls.finishEnrollment,
}))
vi.mock('@simplewebauthn/browser', () => ({ startRegistration: calls.enroll }))
vi.mock('#/features/attendance-security/verify-clock', () => ({
  verifyClockIntent: calls.verify,
  ClockVerificationError: class extends Error {},
}))
vi.mock('../attendance.functions', () => ({
  readMyAttendance: calls.read,
  startMyWork: calls.start,
  finishMyWork: calls.finish,
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('#/features/business-trips/business-trips.functions', () => ({
  getOwnCurrentBusinessTripFn: calls.trip,
}))
vi.mock('#/hooks/use-business-notification-refresh', () => ({
  useBusinessNotificationRefresh: vi.fn(),
}))
vi.mock('sonner', () => ({
  toast: { success: calls.success, error: calls.error },
}))
vi.mock('@number-flow/react', () => ({
  default: ({ value }: { value: number }) => (
    <span data-number-flow="">{value}</span>
  ),
}))
vi.mock('motion/react', () => ({
  useReducedMotion: () => true,
  MotionConfig: ({ children }: { children: ReactNode }) => children,
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  motion: {
    div: ({
      children,
      className,
    }: {
      children: ReactNode
      className: string
    }) => <div className={className}>{children}</div>,
    time: ({
      children,
      className,
      dateTime,
      'aria-label': ariaLabel,
    }: {
      children: ReactNode
      className: string
      dateTime: string
      'aria-label': string
    }) => (
      <time className={className} dateTime={dateTime} aria-label={ariaLabel}>
        {children}
      </time>
    ),
  },
}))

const sessionId = '019a4fb0-1234-7000-8000-123456789012'
function overview(): Overview {
  return {
    serverNow: '2026-11-04T07:00:00.000Z',
    approvedLeave: null,
    businessTrip: null,
    remoteWorkday: false,
    restDayClockInAllowed: true,
    clockBlock: null,
    clockBlockExempt: false,
    nightLock: null,
    restPeriod: null,
    workday: {
      date: '2026-11-04',
      timezone: 'Asia/Tbilisi',
      kind: 'scheduled',
      effectiveFrom: '2026-11-01',
      start: '10:00',
      end: '19:00',
      startsAt: '2026-11-04T06:00:00.000Z',
      endsAt: '2026-11-04T15:00:00.000Z',
    },
    openSession: null,
    lastSessionId: null,
    today: null,
    recent: [],
    recentAbsences: [],
    salaryKind: 'monthly',
    gpsZone: null,
    week: { seconds: 0, days: 0, lateSeconds: 0, daily: [] },
  }
}
function working(): Overview {
  const initial = overview()
  const day = {
    date: initial.workday.date,
    timezone: 'Asia/Tbilisi',
    firstIn: '2026-11-04T06:00:00.000Z',
    lastOut: null,
    seconds: 3600,
    lateSeconds: 0,
    earlySeconds: 0,
    earlyStartSeconds: 0,
    outsideSeconds: 0,
    approvedOutsideSeconds: 0,
    pendingReviews: 0,
    rejectedReviews: 0,
    requiresReview: false,
    corrected: false,
    incomplete: true,
  }
  return {
    ...initial,
    openSession: {
      id: sessionId,
      workDate: day.date,
      timezone: day.timezone,
      startedAt: day.firstIn,
      endedAt: null,
      expectedEndAt: '2026-11-04T15:00:00.000Z',
      expectedStartAt: '2026-11-04T06:00:00.000Z',
      maxOpenHours: 14,
      lateStartGraceMinutes: 15,
      earlyStartGraceMinutes: 5,
    },
    lastSessionId: sessionId,
    today: day,
    recent: [day],
    week: {
      seconds: 3600,
      days: 1,
      lateSeconds: 0,
      daily: [{ date: day.date, seconds: day.seconds }],
    },
  }
}
beforeEach(() => {
  vi.clearAllMocks()
  calls.realtime.clear()
  calls.trip.mockReset().mockResolvedValue({ ok: true, value: null })
  calls.deviceStatus.mockReset().mockResolvedValue({
    ok: true,
    value: {
      browserApprovalRequired: false,
      passkeyRequired: false,
      clockNetworkAllowed: true,
      currentDevice: null,
    },
  })
  calls.requestDevice.mockReset().mockResolvedValue({ ok: true, value: {} })
  calls.register.mockReset().mockResolvedValue({
    ok: true,
    value: {
      challengeId: sessionId,
      options: { challenge: 'registration-challenge' },
    },
  })
  calls.enroll.mockReset().mockResolvedValue({ id: 'credential' })
  calls.finishEnrollment.mockReset().mockResolvedValue({ ok: true, value: {} })
  calls.verify
    .mockReset()
    .mockImplementation(async (intent: unknown) => ({ intent }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('persisted attendance dashboard', () => {
  it('replaces clock-in with the business trip banner on a trip day', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    calls.trip.mockResolvedValue({
      ok: true,
      value: {
        tripId: 'trip-1',
        title: 'ბათუმის ობიექტი',
        stopLabel: 'ბათუმი',
        startDate: '2027-01-08',
        endDate: '2027-01-10',
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(await screen.findByText('დღეს მივლინებაში ხართ')).toBeInTheDocument()
    expect(
      screen.getByText('სამუშაო საათები ავტომატურად ჩაითვლება.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).not.toBeInTheDocument()
  })
  it('still lets a person added to a trip while clocked in finish the session', async () => {
    calls.read.mockResolvedValue({ ok: true, value: working() })
    calls.trip.mockResolvedValue({
      ok: true,
      value: {
        tripId: 'trip-1',
        title: 'ბათუმის ობიექტი',
        stopLabel: 'ბათუმი',
        startDate: '2027-01-08',
        endDate: '2027-01-10',
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('button', { name: 'სამუშაოს დასრულება' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('დღეს მივლინებაში ხართ')).not.toBeInTheDocument()
  })
  it.each([true, false])(
    'shows the remote badge beside the clock status when remote is %s',
    async (remoteWorkday) => {
      calls.read.mockResolvedValue({
        ok: true,
        value: { ...overview(), remoteWorkday },
      })
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" dashboardLayout />
        </ModalProvider>,
      )
      const status = await screen.findByText('არ დაწყებულა')
      if (remoteWorkday)
        expect(status.previousElementSibling).toHaveTextContent('დისტანციურად')
      else expect(screen.queryByText('დისტანციურად')).toBeNull()
    },
  )
  it('allows another same-day clock-in when prior closed sessions exceed 18 combined hours', async () => {
    const state = working()
    state.openSession = null
    state.today!.seconds = 18 * 3600
    calls.read.mockResolvedValue({ ok: true, value: state })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeEnabled()
    expect(
      screen.queryByText(/18-საათიანი ჯამური ზღვარი/),
    ).not.toBeInTheDocument()
  })
  it.each([
    ['სამუშაოს დაწყება', false],
    ['სამუშაოს დასრულება', true],
  ])(
    'disables %s with a workplace network warning off the office network',
    async (label, clockedIn) => {
      calls.read.mockResolvedValue({
        ok: true,
        value: clockedIn ? working() : overview(),
      })
      calls.deviceStatus.mockResolvedValue({
        ok: true,
        value: {
          browserApprovalRequired: false,
          passkeyRequired: false,
          clockNetworkAllowed: false,
          currentDevice: null,
        },
      })
      const user = userEvent.setup()
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" />
        </ModalProvider>,
      )
      expect(
        await screen.findByText(
          /შესაძლებელია მხოლოდ სამსახურის ინტერნეტთან დაკავშირებისას/,
        ),
      ).toBeInTheDocument()
      expect(screen.getByText('საჭიროა სამსახურის ქსელი')).toBeInTheDocument()
      const button = screen.getByRole('button', { name: label })
      expect(button).toBeDisabled()
      await user.click(button)
      expect(calls.verify).not.toHaveBeenCalled()
      expect(calls.start).not.toHaveBeenCalled()
      expect(calls.finish).not.toHaveBeenCalled()
    },
  )
  it('keeps the clock button enabled without a warning on the office network', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await waitFor(() => expect(calls.deviceStatus).toHaveBeenCalled())
    expect(
      await screen.findByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeEnabled()
    expect(screen.queryByText('საჭიროა სამსახურის ქსელი')).toBeNull()
  })
  it.each([false, true])(
    'waits for explicit activation on a newly identified browser with Passkey=%s',
    async (passkeyRequired) => {
      calls.read.mockResolvedValue({ ok: true, value: overview() })
      const device = {
        id: sessionId,
        name: 'დასწრების ბრაუზერი',
        state: 'unrequested',
        hasPasskey: false,
      }
      const policy = { browserApprovalRequired: true, passkeyRequired }
      calls.deviceStatus.mockResolvedValue({
        ok: true,
        value: { ...policy, currentDevice: device },
      })
      calls.requestDevice.mockImplementation(async () => {
        calls.deviceStatus.mockResolvedValue({
          ok: true,
          value: { ...policy, currentDevice: { ...device, state: 'pending' } },
        })
        return { ok: true, value: {} }
      })
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" />
        </ModalProvider>,
      )
      const activate = await screen.findByRole('button', {
        name: 'მოწყობილობის აქტივაციის მოთხოვნა',
      })
      expect(calls.requestDevice).not.toHaveBeenCalled()
      expect(
        screen.queryByRole('button', { name: 'Passkey-ის დამატება' }),
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
      ).toBeDisabled()
      await userEvent.setup().click(activate)
      const pending = await screen.findByRole('button', {
        name: 'მოთხოვნა გაგზავნილია',
      })
      expect(pending).toBeDisabled()
      await userEvent.setup().click(pending)
      expect(calls.requestDevice).toHaveBeenCalledExactlyOnceWith({
        data: { name: device.name },
      })
      expect(calls.enroll).not.toHaveBeenCalled()
      expect(calls.start).not.toHaveBeenCalled()
    },
  )
  it('requires manual activation before offering passkey enrollment and waits for HR without recording attendance', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    calls.deviceStatus.mockResolvedValue({
      ok: true,
      value: { passkeyRequired: true, currentDevice: null },
    })
    calls.requestDevice.mockImplementation(async () => {
      calls.deviceStatus.mockResolvedValue({
        ok: true,
        value: {
          browserApprovalRequired: true,
          passkeyRequired: true,
          currentDevice: {
            id: sessionId,
            name: 'დასწრების ბრაუზერი',
            state: 'pending',
            hasPasskey: false,
          },
        },
      })
      return { ok: true, value: {} }
    })
    calls.finishEnrollment.mockImplementation(async () => {
      calls.deviceStatus.mockResolvedValue({
        ok: true,
        value: {
          passkeyRequired: true,
          currentDevice: {
            id: sessionId,
            name: 'დასწრების ბრაუზერი',
            state: 'pending',
            hasPasskey: true,
          },
        },
      })
      return { ok: true, value: {} }
    })
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(calls.requestDevice).not.toHaveBeenCalled()
    await user.click(
      await screen.findByRole('button', {
        name: 'მოწყობილობის აქტივაციის მოთხოვნა',
      }),
    )
    expect(
      await screen.findByRole('button', { name: 'მოთხოვნა გაგზავნილია' }),
    ).toBeDisabled()
    const enroll = await screen.findByRole('button', {
      name: 'Passkey-ის დამატება',
    })
    expect(
      screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeDisabled()
    await user.click(enroll)
    expect(calls.requestDevice).toHaveBeenCalledExactlyOnceWith({
      data: { name: 'დასწრების ბრაუზერი' },
    })
    expect(calls.enroll).toHaveBeenCalledWith({
      optionsJSON: { challenge: 'registration-challenge' },
    })
    await waitFor(() =>
      expect(calls.finishEnrollment).toHaveBeenCalledWith({
        data: { challengeId: sessionId, response: { id: 'credential' } },
      }),
    )
    expect(
      await screen.findByText(
        /მოთხოვნა გაგზავნილია\. დაელოდეთ HR-ის დადასტურებას\./,
      ),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeDisabled()
    expect(calls.start).not.toHaveBeenCalled()
    expect(calls.verify).not.toHaveBeenCalled()
  })
  it('keeps cancelled enrollment retryable without approving the device or clocking in', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    calls.deviceStatus.mockResolvedValue({
      ok: true,
      value: {
        passkeyRequired: true,
        currentDevice: {
          id: sessionId,
          name: 'ბრაუზერი',
          state: 'approved',
          hasPasskey: false,
        },
      },
    })
    calls.enroll.mockRejectedValue(new Error('cancelled'))
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Passkey-ის დამატება' }))
    await waitFor(() =>
      expect(calls.error).toHaveBeenCalledExactlyOnceWith(
        'Passkey ვერ დაემატა. სცადეთ ხელახლა ან დაუკავშირდით HR-ს.',
      ),
    )
    expect(calls.requestDevice).not.toHaveBeenCalled()
    expect(calls.finishEnrollment).not.toHaveBeenCalled()
    expect(calls.start).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: 'Passkey-ის დამატება' }),
    ).toBeEnabled()
  })
  it('explicitly requests activation again for a revoked browser and retains the existing passkey', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    const device = {
      id: sessionId,
      name: 'ბრაუზერი',
      state: 'revoked',
      hasPasskey: true,
    }
    calls.deviceStatus.mockResolvedValue({
      ok: true,
      value: { passkeyRequired: true, currentDevice: device },
    })
    calls.requestDevice.mockImplementation(async () => {
      calls.deviceStatus.mockResolvedValue({
        ok: true,
        value: {
          passkeyRequired: true,
          currentDevice: { ...device, state: 'pending' },
        },
      })
      return { ok: true, value: {} }
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    const button = await screen.findByRole('button', {
      name: 'ხელახალი დადასტურების მოთხოვნა',
    })
    const prompt = screen.getByRole('region', { name: 'Passkey-ის დამატება' })
    expect(within(prompt).getByRole('note')).toHaveTextContent(
      'ბიომეტრიით ან PIN კოდით',
    )
    expect(within(prompt).queryByText('გაუქმებული')).not.toBeInTheDocument()
    expect(
      within(prompt).queryByText('Passkey დამატებულია'),
    ).not.toBeInTheDocument()
    expect(within(prompt).queryByText('ბრაუზერი')).not.toBeInTheDocument()
    expect(within(prompt).queryByRole('link')).not.toBeInTheDocument()
    await userEvent.setup().click(button)
    await waitFor(() =>
      expect(calls.requestDevice).toHaveBeenCalledWith({
        data: { name: 'ბრაუზერი' },
      }),
    )
    expect(
      await screen.findByRole('button', { name: 'მოთხოვნა გაგზავნილია' }),
    ).toBeDisabled()
    expect(calls.register).not.toHaveBeenCalled()
    expect(calls.enroll).not.toHaveBeenCalled()
    expect(calls.start).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeDisabled()
  })
  it('does not prompt for passkeys when the admin disabled the extra check', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await screen.findByRole('button', { name: 'სამუშაოს დაწყება' })
    expect(
      screen.queryByRole('button', { name: 'Passkey-ის დამატება' }),
    ).not.toBeInTheDocument()
    expect(calls.enroll).not.toHaveBeenCalled()
  })
  it.each([
    [
      'cooldown',
      { ok: false, message: 'ხელახლა მოთხოვნა 10 წამში იქნება შესაძლებელი.' },
      'ხელახლა მოთხოვნა 10 წამში იქნება შესაძლებელი.',
    ],
    [
      'network restriction',
      { ok: false, message: 'ამ ქსელიდან წვდომა აკრძალულია.' },
      'ამ ქსელიდან წვდომა აკრძალულია.',
    ],
    [
      'unexpected failure',
      new Error('Private network diagnostic'),
      'აქტივაცია ვერ დასრულდა. სცადეთ მოგვიანებით ან დაუკავშირდით HR-ს.',
    ],
  ])(
    'explains %s when retrying a rejected automatic browser request',
    async (_kind, result, message) => {
      calls.read.mockResolvedValue({ ok: true, value: overview() })
      calls.deviceStatus.mockResolvedValue({
        ok: true,
        value: {
          browserApprovalRequired: true,
          passkeyRequired: false,
          currentDevice: {
            id: sessionId,
            name: 'ბრაუზერი',
            state: 'rejected',
            hasPasskey: false,
          },
        },
      })
      if (result instanceof Error) calls.requestDevice.mockRejectedValue(result)
      else calls.requestDevice.mockResolvedValue(result)
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" />
        </ModalProvider>,
      )
      await userEvent.setup().click(
        await screen.findByRole('button', {
          name: 'ხელახალი დადასტურების მოთხოვნა',
        }),
      )
      await waitFor(() => expect(calls.error).toHaveBeenCalledWith(message))
      expect(calls.success).not.toHaveBeenCalled()
      expect(calls.start).not.toHaveBeenCalled()
      expect(
        screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
      ).toBeDisabled()
    },
  )
  it.each([false, true])(
    'requests token-only reactivation with retained passkey=%s without starting enrollment',
    async (hasPasskey) => {
      calls.read.mockResolvedValue({ ok: true, value: overview() })
      const device = {
        id: sessionId,
        name: 'ბრაუზერი',
        state: 'rejected',
        hasPasskey,
      }
      const status = { browserApprovalRequired: true, passkeyRequired: false }
      calls.deviceStatus.mockResolvedValue({
        ok: true,
        value: { ...status, currentDevice: device },
      })
      calls.requestDevice.mockImplementation(async () => {
        calls.deviceStatus.mockResolvedValue({
          ok: true,
          value: { ...status, currentDevice: { ...device, state: 'pending' } },
        })
        return { ok: true, value: {} }
      })
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" />
        </ModalProvider>,
      )
      await userEvent.setup().click(
        await screen.findByRole('button', {
          name: 'ხელახალი დადასტურების მოთხოვნა',
        }),
      )
      await waitFor(() =>
        expect(calls.success).toHaveBeenCalledExactlyOnceWith(
          'მოწყობილობის მოთხოვნა გაგზავნილია.',
        ),
      )
      expect(calls.requestDevice).toHaveBeenCalledExactlyOnceWith({
        data: { name: 'ბრაუზერი' },
      })
      await waitFor(() =>
        expect(
          screen.queryByRole('button', {
            name: 'ხელახალი დადასტურების მოთხოვნა',
          }),
        ).not.toBeInTheDocument(),
      )
      expect(calls.register).not.toHaveBeenCalled()
      expect(calls.enroll).not.toHaveBeenCalled()
      expect(calls.finishEnrollment).not.toHaveBeenCalled()
      expect(calls.start).not.toHaveBeenCalled()
      expect(
        screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
      ).toBeDisabled()
    },
  )
  it('enables the clock-in button immediately when HR approves the device over realtime', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    const device = {
      id: sessionId,
      name: 'დასწრების ბრაუზერი',
      state: 'pending',
      hasPasskey: false,
    }
    calls.deviceStatus.mockResolvedValue({
      ok: true,
      value: {
        browserApprovalRequired: true,
        passkeyRequired: false,
        currentDevice: device,
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" dashboardLayout />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('button', { name: 'მოთხოვნა გაგზავნილია' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeDisabled()

    calls.deviceStatus.mockResolvedValue({
      ok: true,
      value: {
        browserApprovalRequired: true,
        passkeyRequired: false,
        currentDevice: { ...device, state: 'approved' },
      },
    })
    act(() => {
      emitRealtime('devices', { changed: true, recipientId: 'employee' })
    })
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
      ).toBeEnabled(),
    )
    expect(
      screen.queryByRole('button', { name: 'მოთხოვნა გაგზავნილია' }),
    ).not.toBeInTheDocument()
  })
  it('does not open a native passkey dialog when the server policy changed since the page loaded', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    calls.deviceStatus.mockResolvedValue({
      ok: true,
      value: {
        browserApprovalRequired: true,
        passkeyRequired: true,
        currentDevice: {
          id: sessionId,
          name: 'ბრაუზერი',
          state: 'pending',
          hasPasskey: false,
        },
      },
    })
    const message = 'Passkey-ით გადამოწმება გამორთულია. განაახლეთ გვერდი.'
    calls.register.mockResolvedValue({ ok: false, message })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Passkey-ის დამატება' }))
    await waitFor(() => expect(calls.error).toHaveBeenCalledWith(message))
    expect(calls.enroll).not.toHaveBeenCalled()
    expect(calls.finishEnrollment).not.toHaveBeenCalled()
    expect(calls.start).not.toHaveBeenCalled()
  })
  it('shows HR approval information without manual keys in automatic browser mode', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    calls.deviceStatus.mockResolvedValue({
      ok: true,
      value: {
        browserApprovalRequired: true,
        passkeyRequired: false,
        currentDevice: {
          id: sessionId,
          name: 'ბრაუზერი',
          state: 'pending',
          hasPasskey: false,
        },
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('region', { name: 'ბრაუზერის დადასტურება' }),
    ).toHaveTextContent('დაელოდეთ HR-ის დადასტურებას')
    expect(
      screen.queryByRole('button', { name: 'Passkey-ის დამატება' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText('მოწყობილობის სახელი'),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeDisabled()
    expect(calls.enroll).not.toHaveBeenCalled()
  })
  it.each(['day_off', 'vacation', 'sick_leave'] as const)(
    'shows approved %s instead of ordinary schedule and work-goal prompts',
    async (kind) => {
      const state = overview()
      state.approvedLeave = {
        kind,
        startDate: '2026-11-04',
        endDate:
          kind === 'sick_leave'
            ? null
            : kind === 'vacation'
              ? '2026-11-06'
              : '2026-11-04',
      }
      calls.read.mockResolvedValue({ ok: true, value: state })
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" dashboardLayout />
        </ModalProvider>,
      )
      expect(
        await screen.findByText(
          kind === 'sick_leave'
            ? 'დღეს ბიულეტენზე ხართ'
            : kind === 'vacation'
              ? 'დღეს შვებულებაში ხართ'
              : 'დღეს Day off გაქვთ',
          { selector: '[data-slot="alert-title"]' },
        ),
      ).toBeVisible()
      expect(
        screen.getAllByText(
          kind === 'sick_leave'
            ? '4 ნოემბერი 2026 / მიმდინარე'
            : kind === 'vacation'
              ? '4 ნოემბერი 2026 / 6 ნოემბერი 2026'
              : '4 ნოემბერი 2026',
        ).length,
      ).toBeGreaterThanOrEqual(1)
      expect(
        screen.queryByText('მიზანი: 8 სთ მუშაობა + 1 სთ შესვენება'),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByText('9 საათზე ნაკლები (1 საათი შესვენება)'),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('progressbar', { name: 'დღის მიზნის შესრულება' }),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByText('მუშაობის ხანგრძლივობა'),
      ).not.toBeInTheDocument()
      expect(
        screen.getByText(/სამუშაო მიზანი არ არის განსაზღვრული/),
      ).toBeVisible()
      expect(
        screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
      ).toBeVisible()
    },
  )
  it('keeps an open attendance session visible during approved vacation', async () => {
    const state = working()
    state.approvedLeave = {
      kind: 'vacation',
      startDate: '2026-11-04',
      endDate: '2026-11-06',
    }
    calls.read.mockResolvedValue({ ok: true, value: state })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" dashboardLayout />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('button', { name: 'სამუშაოს დასრულება' }),
    ).toBeEnabled()
    expect(screen.getByText('მუშაობთ')).toBeVisible()
    expect(screen.getByText('დღეს შვებულებაში ხართ')).toBeVisible()
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('01:00:00')
  })
  it('shows a full week of actual daily totals and labels future days separately', () => {
    const state = working()
    state.week = {
      seconds: 3 * 3600 + 25 * 60 + 40,
      days: 2,
      lateSeconds: 60,
      daily: [
        { date: '2026-11-02', seconds: 2 * 3600 },
        { date: '2026-11-04', seconds: 3600 },
      ],
    }
    render(<AttendanceWeeklyWidget overview={state} />)
    const chart = screen.getByRole('figure', {
      name: 'კვირის განმავლობაში აღრიცხული დრო',
    })
    expect(within(chart).getAllByRole('listitem')).toHaveLength(7)
    expect(
      within(chart).getByRole('listitem', {
        name: '2 ნოემბერი 2026, აღრიცხულია 02:00',
      }),
    ).toBeVisible()
    expect(
      within(chart).getByRole('listitem', {
        name: '4 ნოემბერი 2026, აღრიცხულია 01:00',
      }),
    ).toBeVisible()
    expect(
      within(chart).getByRole('listitem', {
        name: '5 ნოემბერი 2026, მომავალი დღე',
      }),
    ).toBeVisible()
    expect(screen.getByText(/^2 - 8 /)).toBeVisible()
    expect(screen.getByText('2 სამუშაო დღე')).toBeVisible()
    expect(screen.getByText('დაგვიანება 00:01')).toBeVisible()
    // The weekly total shows whole hours and minutes rather than decimal hours.
    expect(
      screen.getByText((_, element) => element?.textContent === '3 სთ 25 წთ'),
    ).toBeVisible()
  })
  it('keeps existing weekly totals usable while an older cached response awaits refresh', async () => {
    const state = working()
    const { daily, ...legacyWeek } = state.week
    expect(daily).toHaveLength(1)
    calls.read.mockResolvedValue({
      ok: true,
      value: { ...state, week: legacyWeek },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" dashboardLayout />
      </ModalProvider>,
    )
    await screen.findByRole('button', { name: 'სამუშაოს დასრულება' })
    expect(screen.getByText('ამ კვირაში')).toBeVisible()
    expect(
      screen.queryByRole('figure', {
        name: 'კვირის განმავლობაში აღრიცხული დრო',
      }),
    ).not.toBeInTheDocument()
  })
  it('advances the daily goal with the live session and completes only at nine recorded hours', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const state = working()
    if (!state.today) throw new Error('Missing working fixture')
    state.today.seconds = 9 * 3600 - 1
    render(<DailyGoalWidget overview={state} />)
    const progress = screen.getByRole('progressbar', {
      name: 'დღის მიზნის შესრულება',
    })
    expect(progress).toHaveAttribute('aria-valuenow', '99')
    expect(screen.getByText('00:01')).toBeVisible()
    expect(screen.queryByText('მიზანი მიღწეულია')).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1000))
    expect(progress).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByText('00:00')).toBeVisible()
    expect(screen.getByText('მიზანი მიღწეულია')).toBeVisible()
  })
  it("keeps yesterday's open session out of today's progress", () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const state = working()
    state.workday.date = '2026-11-05'
    state.today = null
    render(<DailyGoalWidget overview={state} />)
    act(() => vi.advanceTimersByTime(60000))
    expect(
      screen.getByRole('progressbar', { name: 'დღის მიზნის შესრულება' }),
    ).toHaveAttribute('aria-valuenow', '0')
    expect(screen.getByText('09:00')).toBeVisible()
  })
  it('caps completed daily progress without negative remaining time', () => {
    const state = working()
    if (!state.today) throw new Error('Missing working fixture')
    state.today.seconds = 10 * 3600
    state.openSession = null
    render(<DailyGoalWidget overview={state} />)
    expect(
      screen.getByRole('progressbar', { name: 'დღის მიზნის შესრულება' }),
    ).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByText('00:00')).toBeVisible()
  })
  it.each(['day_off', 'unconfigured'] as const)(
    'does not invent a daily work target for %s',
    (kind) => {
      const state = overview()
      state.workday.kind = kind
      render(<DailyGoalWidget overview={state} />)
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
      expect(
        screen.getByText(
          kind === 'day_off'
            ? 'დღეს დასვენების დღეა.'
            : 'მიზნის საჩვენებლად საჭიროა სამუშაო განრიგი.',
        ),
      ).toBeVisible()
    },
  )
  it('keeps the loaded dashboard when a refresh after returning to the tab fails', async () => {
    calls.read
      .mockResolvedValueOnce({ ok: true, value: overview() })
      .mockRejectedValueOnce(new Error('private failure details'))
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" dashboardLayout />
      </ModalProvider>,
    )
    await screen.findByRole('button', { name: 'სამუშაოს დაწყება' })
    // The cached overview is stale after half an hour in another tab.
    const returnedAt = Date.now() + 30 * 60_000
    vi.spyOn(Date, 'now').mockReturnValue(returnedAt)
    try {
      act(() => {
        focusManager.setFocused(false)
        focusManager.setFocused(true)
      })
      expect(
        await screen.findByText(
          'მონაცემები ვერ განახლდა. ნაჩვენებია ბოლოს ჩატვირთული ინფორმაცია.',
        ),
      ).toBeVisible()
    } finally {
      focusManager.setFocused(undefined)
    }
    expect(calls.read).toHaveBeenCalledTimes(2)
    expect(
      screen.getByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'გვერდის განახლება' }),
    ).toBeVisible()
    expect(screen.queryByText(/private failure details/)).toBeNull()
  })
  it('adds the Georgian current-day widget only to the compact dashboard layout', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    const view = (dashboardLayout: boolean) => (
      <ModalProvider>
        <AttendanceOverview
          actorId="employee"
          dashboardLayout={dashboardLayout}
          greetingName={dashboardLayout ? 'ანა' : undefined}
        />
      </ModalProvider>
    )
    const { rerender } = render(view(false))
    await screen.findByRole('button', { name: 'სამუშაოს დაწყება' })
    expect(screen.queryByText('დღევანდელი თარიღი')).not.toBeInTheDocument()
    rerender(view(true))
    expect(
      screen.getByRole('heading', { level: 1, name: /^დილა მშვიდობისა, ანა/ }),
    ).toBeVisible()
    expect(screen.getByText('დღევანდელი თარიღი')).toBeVisible()
    expect(screen.getByRole('grid', { name: 'ნოემბერი 2026' })).toBeVisible()
    // The dashboard drops the recent-attendance table; the weekly card links to the history.
    expect(
      screen.queryByRole('table', { name: 'ბოლო დასწრებები' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'დასწრების ისტორიის გახსნა' }),
    ).toHaveAttribute('href', '/attendance')
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('00:00:00')
    expect(calls.read).toHaveBeenCalledOnce()
  })
  it('keeps attendance focused on the current session and recent records', async () => {
    calls.read.mockResolvedValue({ ok: true, value: working() })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('button', { name: 'სამუშაოს დასრულება' }),
    ).toBeEnabled()
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('01:00:00')
    expect(screen.getByText('10:00 - 19:00')).toBeVisible()
    expect(screen.getByRole('table', { name: 'ბოლო დასწრებები' })).toBeVisible()
    expect(screen.getByRole('columnheader', { name: 'გასვლა' })).toBeVisible()
    expect(screen.queryByText('ამ კვირაში')).not.toBeInTheDocument()
    expect(screen.queryByText('დღევანდელი თარიღი')).not.toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })
  it('shows an unpaid day off between the recent work days', async () => {
    const state = working()
    calls.read.mockResolvedValue({
      ok: true,
      value: {
        ...state,
        recent: [
          ...state.recent,
          {
            ...state.recent[0],
            date: '2026-11-02',
            incomplete: false,
            lastOut: '2026-11-02T15:00:00.000Z',
          },
        ],
        recentAbsences: [
          {
            id: 'unpaid',
            kind: 'unpaid_day_off',
            startDate: '2026-11-03',
            endDate: '2026-11-03',
            status: 'approved',
          },
        ],
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    const rows = within(
      await screen.findByRole('table', { name: 'ბოლო დასწრებები' }),
    ).getAllByRole('row')
    expect(rows).toHaveLength(4)
    expect(rows[2]).toHaveTextContent('3 ნოე')
    expect(rows[2]).toHaveTextContent('უხელფასო Day off')
    expect(rows[2]).toHaveTextContent('დამტკიცებული')
  })
  it.each([true, false])(
    'hides internal pending-review status on employee screens while running=%s',
    async (running) => {
      const state = working()
      if (!state.today) throw new Error('Missing working fixture')
      state.today.pendingReviews = 1
      state.today.incomplete = running
      if (!running) state.openSession = null
      calls.read.mockResolvedValue({ ok: true, value: state })
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" />
        </ModalProvider>,
      )
      await screen.findByRole('button', {
        name: running ? 'სამუშაოს დასრულება' : 'სამუშაოს დაწყება',
      })
      expect(screen.queryByText('განხილვის მოლოდინში')).not.toBeInTheDocument()
      expect(
        screen.getAllByText('9 საათზე ნაკლები (1 საათი შესვენება)').length,
      ).toBeGreaterThan(0)
    },
  )
  it('uses Georgian calendar dates and distinguishes attendance states', () => {
    expect(formatAttendanceDate('2026-11-04')).toBe('4 ნოემბერი 2026')
    expect(attendanceStatus(overview())).toEqual({
      label: 'არ დაწყებულა',
      variant: 'yellow',
    })
    expect(attendanceStatus(working())).toEqual({
      label: 'მუშაობთ',
      variant: 'green',
    })
    const active = working()
    expect(
      attendanceStatus({
        ...active,
        openSession: active.openSession
          ? { ...active.openSession, workDate: '2026-11-03' }
          : null,
      }),
    ).toEqual({ label: 'წინა დღეს დაწყებული', variant: 'secondary' })
    for (const [lateSeconds, earlySeconds, variant] of [
      [0, 0, 'green'],
      [60, 0, 'orange'],
      [0, 60, 'yellow'],
      [60, 60, 'orange'],
    ] as const) {
      expect(
        attendanceStatus({
          ...active,
          openSession: null,
          today: active.today
            ? { ...active.today, incomplete: false, lateSeconds, earlySeconds }
            : null,
        }),
      ).toEqual({ label: 'დასრულებულია', variant })
    }
    const initial = overview()
    expect(
      attendanceStatus({
        ...initial,
        workday: { ...initial.workday, kind: 'unconfigured' },
      }),
    ).toEqual({ label: 'განრიგი არ არის', variant: 'orange' })
    expect(
      attendanceStatus({
        ...initial,
        workday: { ...initial.workday, kind: 'day_off' },
      }),
    ).toEqual({ label: 'დასვენების დღე', variant: 'secondary' })
    // A trip day is paid without a clock-in, so it is not "not started" (decision 16).
    const trip = {
      title: 'ბათუმის ობიექტი',
      startDate: '2026-11-03',
      endDate: '2026-11-05',
    }
    expect(attendanceStatus({ ...initial, businessTrip: trip })).toEqual({
      label: 'მივლინება',
      variant: 'blue',
    })
    expect(
      attendanceStatus({
        ...initial,
        businessTrip: trip,
        workday: { ...initial.workday, kind: 'day_off' },
      }),
    ).toEqual({ label: 'მივლინება', variant: 'blue' })
    expect(attendanceStatus({ ...active, businessTrip: trip }).label).toBe(
      'მუშაობთ',
    )
  })
  it('shows a Georgian loading state without offering actions', () => {
    calls.read.mockReturnValue(new Promise(() => {}))
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      screen.getByRole('status', { name: 'დასწრება იტვირთება' }),
    ).toHaveAttribute('aria-busy', 'true')
    expect(
      screen.queryByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).not.toBeInTheDocument()
  })
  it('disables check-in without a configured schedule and does not fabricate history', async () => {
    const initial = overview()
    calls.read.mockResolvedValue({
      ok: true,
      value: {
        ...initial,
        workday: { ...initial.workday, kind: 'unconfigured' },
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeDisabled()
    expect(screen.getByText('დასწრების ჩანაწერები ჯერ არ არის.')).toBeVisible()
  })
  it('requires confirmation on a nonworking day and cancellation does not start work', async () => {
    const state = overview()
    state.workday = {
      ...state.workday,
      kind: 'day_off',
      startsAt: null,
      endsAt: null,
      start: null,
      end: null,
    }
    calls.read.mockResolvedValue({ ok: true, value: state })
    calls.start.mockResolvedValue({ ok: true, value: { id: sessionId } })
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    const button = await screen.findByRole('button', {
      name: 'სამუშაოს დაწყება',
    })
    expect(button).toBeEnabled()
    expect(screen.getByText('არასამუშაო დღე')).toBeVisible()
    await user.click(button)
    const dialog = await screen.findByRole('dialog', {
      name: 'არასამუშაო დღეს მუშაობა',
    })
    expect(calls.start).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'გაუქმება' }))
    expect(calls.start).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    await user.click(button)
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'მუშაობის დაწყება',
      }),
    )
    await waitFor(() => expect(calls.start).toHaveBeenCalledOnce())
    expect(
      calls.start.mock.calls[0][0].data.intent.data.confirmedNonWorkingDate,
    ).toBe('2026-11-04')
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(calls.success).toHaveBeenCalledExactlyOnceWith(
      'სამუშაოს დაწყება დაფიქსირდა.',
    )
  })
  it.each(['day_off', 'vacation', 'sick_leave'] as const)(
    'asks before restarting work during approved %s and submits only after confirmation',
    async (kind) => {
      const state = working()
      state.openSession = null
      if (!state.today) throw new Error('Missing attendance fixture')
      state.today.incomplete = false
      state.approvedLeave = {
        kind,
        startDate: '2026-11-04',
        endDate:
          kind === 'sick_leave'
            ? null
            : kind === 'vacation'
              ? '2026-11-06'
              : '2026-11-04',
      }
      calls.read.mockResolvedValue({ ok: true, value: state })
      calls.start.mockResolvedValue({ ok: true, value: { id: sessionId } })
      const user = userEvent.setup()
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" dashboardLayout />
        </ModalProvider>,
      )
      const start = await screen.findByRole('button', {
        name: 'სამუშაოს დაწყება',
      })
      await user.click(start)
      const title =
        kind === 'sick_leave'
          ? 'ბიულეტენის დროს მუშაობა'
          : kind === 'vacation'
            ? 'შვებულების დროს მუშაობა'
            : 'Day off-ის დროს მუშაობა'
      const dialog = await screen.findByRole('dialog', { name: title })
      expect(
        within(dialog).getByText(
          kind === 'sick_leave'
            ? /დღეს ბიულეტენზე ხართ/
            : kind === 'vacation'
              ? /დღეს შვებულებაში ხართ/
              : /დღეს Day off გაქვთ/,
        ),
      ).toBeVisible()
      expect(calls.start).not.toHaveBeenCalled()
      await user.click(within(dialog).getByRole('button', { name: 'გაუქმება' }))
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      expect(calls.start).not.toHaveBeenCalled()
      await user.click(start)
      await user.click(
        within(await screen.findByRole('dialog', { name: title })).getByRole(
          'button',
          { name: 'მუშაობის დაწყება' },
        ),
      )
      await waitFor(() => expect(calls.start).toHaveBeenCalledOnce())
      expect(calls.start.mock.calls[0][0].data.intent.data).toMatchObject({
        confirmedNonWorkingDate: '2026-11-04',
        expectedLastSessionId: sessionId,
      })
    },
  )
  it.each([undefined, 'day_off', 'vacation'] as const)(
    'keeps %s confirmation open on failure and blocks repeated submission while pending',
    async (kind) => {
      const state = overview()
      if (kind)
        state.approvedLeave = {
          kind,
          startDate: '2026-11-04',
          endDate: '2026-11-04',
        }
      else state.workday.kind = 'day_off'
      calls.read.mockResolvedValue({ ok: true, value: state })
      let complete: ((result: unknown) => void) | undefined
      calls.start.mockImplementation(
        () =>
          new Promise((resolve) => {
            complete = resolve
          }),
      )
      const user = userEvent.setup()
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" />
        </ModalProvider>,
      )
      await user.click(
        await screen.findByRole('button', { name: 'სამუშაოს დაწყება' }),
      )
      const dialog = await screen.findByRole('dialog')
      const confirm = within(dialog).getByRole('button', {
        name: 'მუშაობის დაწყება',
      })
      await user.click(confirm)
      expect(confirm).toBeDisabled()
      expect(confirm).toHaveAttribute('aria-busy', 'true')
      expect(
        within(dialog).getByRole('button', { name: 'გაუქმება' }),
      ).toBeDisabled()
      await user.keyboard('{Escape}')
      expect(dialog).toBeVisible()
      expect(calls.start).toHaveBeenCalledOnce()
      await act(async () => {
        complete?.({ ok: false, message: 'მოთხოვნა ვერ დასრულდა.' })
      })
      await waitFor(() => expect(confirm).toBeEnabled())
      expect(dialog).toBeVisible()
      expect(calls.success).not.toHaveBeenCalled()
      expect(calls.error).toHaveBeenCalledExactlyOnceWith(
        'მოთხოვნა ვერ დასრულდა.',
      )
    },
  )
  it('offers a distinct setup action when browser approval blocks an employee without recording a punch', async () => {
    const message =
      'მოწყობილობა დასადასტურებელია. გახსენით ანგარიშის უსაფრთხოება და დაუკავშირდით HR-ს.'
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    calls.verify.mockRejectedValueOnce(new ClockVerificationError(message))
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await user.click(
      await screen.findByRole('button', { name: 'სამუშაოს დაწყება' }),
    )
    const warning = await screen.findByRole('alert')
    expect(
      within(warning).getByRole('link', { name: 'მოწყობილობის გამართვა' }),
    ).toHaveAttribute('href', '/settings/security')
    expect(
      warning.querySelector('[data-slot="alert-description"]'),
    ).toHaveTextContent(message)
    expect(
      warning.querySelector('[data-slot="alert-description"]'),
    ).not.toHaveTextContent('მოწყობილობის გამართვა')
    expect(calls.start).not.toHaveBeenCalled()
    expect(calls.success).not.toHaveBeenCalled()
    expect(calls.error).toHaveBeenCalledExactlyOnceWith(message)
  })
  it('refetches the persisted server state after check-in and shows a success toast', async () => {
    let state = overview()
    calls.read.mockImplementation(async () => ({ ok: true, value: state }))
    calls.start.mockImplementation(async () => {
      state = working()
      return { ok: true, value: { id: sessionId } }
    })
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await user.click(
      await screen.findByRole('button', { name: 'სამუშაოს დაწყება' }),
    )
    await screen.findByRole('button', { name: 'სამუშაოს დასრულება' })
    await waitFor(() =>
      expect(calls.success).toHaveBeenCalledExactlyOnceWith(
        'სამუშაოს დაწყება დაფიქსირდა.',
      ),
    )
    expect(
      calls.start.mock.calls[0][0].data.intent.data.expectedLastSessionId,
    ).toBeNull()
    expect(calls.start.mock.calls[0][0].data.intent.data).not.toHaveProperty(
      'employeeId',
    )
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('01:00:00')
  })
  it('prevents repeat submission and keeps the clock stopped until the server confirms check-in', async () => {
    calls.read.mockResolvedValue({ ok: true, value: overview() })
    let complete: ((value: unknown) => void) | undefined
    calls.start.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    )
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    const button = await screen.findByRole('button', {
      name: 'სამუშაოს დაწყება',
    })
    await user.click(button)
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    await user.click(button)
    expect(calls.start).toHaveBeenCalledOnce()
    expect(calls.success).not.toHaveBeenCalled()
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('00:00:00')
    complete?.({ ok: false, message: 'შესვლა ვერ დაფიქსირდა.' })
    await waitFor(() =>
      expect(calls.error).toHaveBeenCalledExactlyOnceWith(
        'შესვლა ვერ დაფიქსირდა.',
      ),
    )
  })
  it('recovers the elapsed time on a fresh load and confirms an early check-out', async () => {
    let state = working()
    calls.read.mockImplementation(async () => ({ ok: true, value: state }))
    calls.finish.mockImplementation(async () => {
      state = { ...state, openSession: null }
      return { ok: true, value: { id: sessionId } }
    })
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await user.click(
      await screen.findByRole('button', { name: 'სამუშაოს დასრულება' }),
    )
    expect(calls.finish).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('08:00')).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: 'დასრულება' }))
    await waitFor(() =>
      expect(calls.finish).toHaveBeenCalledWith({
        data: {
          intent: { kind: 'out', data: { sessionId, confirmEarly: true } },
        },
      }),
    )
    await waitFor(() =>
      expect(calls.success).toHaveBeenCalledExactlyOnceWith(
        'სამუშაოს დასრულება დაფიქსირდა.',
      ),
    )
  })
  it('vacations the timer running after a rejected check-out and reports one safe error', async () => {
    const state = working()
    calls.read.mockResolvedValue({ ok: true, value: state })
    calls.finish.mockResolvedValue({
      ok: false,
      message: 'გასვლა ვერ დაფიქსირდა.',
    })
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await user.click(
      await screen.findByRole('button', { name: 'სამუშაოს დასრულება' }),
    )
    await user.click(screen.getByRole('button', { name: 'დასრულება' }))
    await waitFor(() =>
      expect(calls.error).toHaveBeenCalledExactlyOnceWith(
        'გასვლა ვერ დაფიქსირდა.',
      ),
    )
    expect(calls.success).not.toHaveBeenCalled()
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('01:00:00')
  })
  it.each([1, 9])(
    'confirms checkout after 19:00 with %s elapsed hours',
    async (hours) => {
      const state = working()
      state.serverNow = '2026-11-04T20:00:00.000Z'
      if (!state.today || !state.openSession)
        throw new Error('Missing working fixture')
      state.today.seconds = hours * 3600
      state.today.firstIn = new Date(
        Date.parse(state.serverNow) - hours * 3600000,
      ).toISOString()
      state.openSession.startedAt = state.today.firstIn
      calls.read.mockResolvedValue({ ok: true, value: state })
      const user = userEvent.setup()
      render(
        <ModalProvider>
          <AttendanceOverview actorId="employee" />
        </ModalProvider>,
      )
      await user.click(
        await screen.findByRole('button', { name: 'სამუშაოს დასრულება' }),
      )
      expect(calls.finish).not.toHaveBeenCalled()
      const dialog = screen.getByRole('dialog', { name: 'სამუშაოს დასრულება' })
      expect(within(dialog).getByText('დღეს აღრიცხული დრო')).toBeVisible()
      expect(within(dialog).getByText(`0${hours}:00:00`)).toBeVisible()
      expect(
        within(dialog).queryByText('გასვლა აღირიცხება ადრე დასრულებად.'),
      ).not.toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'გაუქმება' }))
      expect(calls.finish).not.toHaveBeenCalled()
    },
  )
  it('keeps the shared confirmation open and prevents repeat checkout while saving', async () => {
    calls.read.mockResolvedValue({ ok: true, value: working() })
    let complete: ((value: unknown) => void) | undefined
    calls.finish.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    )
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    await user.click(
      await screen.findByRole('button', { name: 'სამუშაოს დასრულება' }),
    )
    const dialog = screen.getByRole('dialog', { name: 'სამუშაოს დასრულება' })
    const confirm = within(dialog).getByRole('button', { name: 'დასრულება' })
    await user.click(confirm)
    expect(confirm).toBeDisabled()
    expect(confirm).toHaveAttribute('aria-busy', 'true')
    expect(
      within(dialog).getByRole('button', { name: 'გაუქმება' }),
    ).toBeDisabled()
    await user.keyboard('{Escape}')
    await user.click(within(dialog).getByRole('button', { name: 'დახურვა' }))
    expect(screen.getByRole('dialog')).toBeVisible()
    await user.click(confirm)
    expect(calls.finish).toHaveBeenCalledOnce()
    complete?.({ ok: false, message: 'გასვლა ვერ დაფიქსირდა.' })
    await waitFor(() => expect(confirm).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: 'გაუქმება' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })
  it('marks an unresolved previous-day session and asks before closing it at the current time', async () => {
    const state = working()
    state.serverNow = '2026-11-05T07:00:00.000Z'
    state.workday = { ...state.workday, date: '2026-11-05' }
    state.today = null
    state.recent = state.recent.map((day) => ({
      ...day,
      seconds: 25 * 3600,
      requiresReview: true,
    }))
    calls.read.mockResolvedValue({ ok: true, value: state })
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    const finish = await screen.findByRole('button', {
      name: 'სამუშაოს დასრულება',
    })
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('25:00:00')
    expect(
      screen.getByText('4 ნოემბერი, 2026 დღის აღრიცხული დრო'),
    ).toBeVisible()
    await user.click(finish)
    expect(
      within(screen.getByRole('dialog')).getByText(
        /ღია ჩანაწერი დასრულდება მიმდინარე დროით/,
      ),
    ).toBeVisible()
    expect(calls.finish).not.toHaveBeenCalled()
  })
  it('advances from the server sample using monotonic time rather than browser wall-clock changes', () => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'performance'],
    })
    render(<ClockTimer seconds={3600} running />)
    act(() => {
      vi.setSystemTime(new Date('2030-01-01'))
      vi.advanceTimersByTime(2000)
    })
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('01:00:02')
  })
  it.each([
    [
      9 * 3600 - 1,
      '9 საათზე ნაკლები (1 საათი შესვენება)',
      'yellow',
      '9 საათი შესრულებულია (1 საათი შესვენება)',
      'green',
    ],
    [
      10 * 3600,
      '9 საათი შესრულებულია (1 საათი შესვენება)',
      'green',
      '10 საათზე მეტი (1 საათი შესვენება)',
      'orange',
    ],
  ] as const)(
    'updates duration color and label while crossing %s seconds',
    (seconds, before, beforeColor, after, afterColor) => {
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'performance'],
      })
      render(<ClockTimer seconds={seconds} running />)
      expect(screen.getByText(before)).toHaveAttribute(
        'data-variant',
        beforeColor,
      )
      expect(
        screen.queryByText('მიზანი: 8 სთ მუშაობა + 1 სთ შესვენება'),
      ).not.toBeInTheDocument()
      act(() => vi.advanceTimersByTime(1000))
      expect(screen.getByText(after)).toHaveAttribute(
        'data-variant',
        afterColor,
      )
    },
  )
  it('summarizes all today sessions plus elapsed time since the server sample', async () => {
    const monotonicTime = vi.spyOn(performance, 'now').mockReturnValue(0)
    const state = working()
    if (!state.today) throw new Error('Missing working fixture')
    state.today.seconds = 2 * 3600
    calls.read.mockResolvedValue({ ok: true, value: state })
    const user = userEvent.setup()
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    const finish = await screen.findByRole('button', {
      name: 'სამუშაოს დასრულება',
    })
    monotonicTime.mockReturnValue(125000)
    await user.click(finish)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('02:02:05')).toBeVisible()
    expect(calls.finish).not.toHaveBeenCalled()
  })
  it('keeps the confirmation and background clock synchronized across a target boundary', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const seconds = 9 * 3600 - 3
    function timers(showConfirmation: boolean) {
      return (
        <ModalProvider>
          <ClockTimer seconds={seconds} running />
          {showConfirmation ? (
            <FinishWorkConfirmation
              oldSession={false}
              workedSeconds={seconds}
              clockStartedAt={0}
              remainingSeconds={3}
              finish={calls.finish}
              submitting={{ current: false }}
            />
          ) : null}
        </ModalProvider>
      )
    }
    const { rerender } = render(timers(false))
    act(() => vi.advanceTimersByTime(1250))
    rerender(timers(true))
    expect(
      screen.getByRole('timer', { name: 'დასრულებამდე აღრიცხული დრო' }),
    ).toHaveTextContent('08:59:58')
    expect(screen.getByText('გასვლა აღირიცხება ადრე დასრულებად.')).toBeVisible()
    act(() => vi.advanceTimersByTime(3750))
    expect(
      screen.getByRole('timer', { name: 'ნამუშევარი დრო' }),
    ).toHaveTextContent('09:00:02')
    expect(
      screen.getByRole('timer', { name: 'დასრულებამდე აღრიცხული დრო' }),
    ).toHaveTextContent('09:00:02')
    for (const badge of screen.getAllByText(
      '9 საათი შესრულებულია (1 საათი შესვენება)',
    ))
      expect(badge).toHaveAttribute('data-variant', 'green')
    expect(
      screen.queryByText('გასვლა აღირიცხება ადრე დასრულებად.'),
    ).not.toBeInTheDocument()
    expect(calls.finish).not.toHaveBeenCalled()
  })
  it('disables clock-in during a night clock-out lock and names when it ends', async () => {
    calls.read.mockResolvedValue({
      ok: true,
      value: {
        ...overview(),
        serverNow: '2026-11-04T22:00:00.000Z',
        nightLock: {
          id: sessionId,
          sessionId,
          clockedOutAt: '2026-11-04T20:10:00.000Z',
          endsAt: '2026-11-04T23:10:00.000Z',
        },
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeDisabled()
    expect(
      screen.getByText('სამუშაოს ხელახლა დაწყება შესაძლებელია 03:10-დან'),
    ).toBeVisible()
  })
  it('replaces clock-in with the rest period notice until 20:00', async () => {
    calls.read.mockResolvedValue({
      ok: true,
      value: {
        ...overview(),
        serverNow: '2026-11-04T15:30:00.000Z',
        restPeriod: {
          startsAt: '2026-11-04T15:15:00.000Z',
          endsAt: '2026-11-04T16:00:00.000Z',
        },
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      await screen.findByText(/სამუშაოს დაწყება შესაძლებელი იქნება/),
    ).toHaveTextContent('სამუშაოს დაწყება შესაძლებელი იქნება 20:00-დან')
    expect(
      screen.queryByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).not.toBeInTheDocument()
  })
  it('tells a blocked employee that the forgotten session was not counted', async () => {
    const initial = overview()
    calls.read.mockResolvedValue({
      ok: true,
      value: {
        ...initial,
        serverNow: '2026-11-05T07:00:00.000Z',
        clockBlock: {
          id: sessionId,
          blockedAt: '2026-11-05T06:00:00.000Z',
          session: {
            id: sessionId,
            workDate: '2026-11-04',
            timezone: 'Asia/Tbilisi',
            startedAt: '2026-11-04T16:00:00.000Z',
            endedAt: '2026-11-05T06:00:00.000Z',
            revision: 1,
          },
        },
        recent: [
          {
            date: '2026-11-04',
            timezone: 'Asia/Tbilisi',
            firstIn: '2026-11-04T06:00:00.000Z',
            lastOut: '2026-11-05T06:00:00.000Z',
            // Only the scheduled shift counts while the block is active.
            seconds: 9 * 3600,
            lateSeconds: 0,
            earlySeconds: 0,
            earlyStartSeconds: 0,
            outsideSeconds: 0,
            approvedOutsideSeconds: 0,
            pendingReviews: 1,
            rejectedReviews: 0,
            requiresReview: true,
            corrected: false,
            incomplete: false,
            uncounted: true,
          },
        ],
      },
    })
    render(
      <ModalProvider>
        <AttendanceOverview actorId="employee" />
      </ModalProvider>,
    )
    expect(
      await screen.findByRole('button', { name: 'სამუშაოს დაწყება' }),
    ).toBeDisabled()
    expect(
      screen.getByText(/ეს სესია ნამუშევარ დროში არ ჩაითვალა/),
    ).toBeVisible()
    expect(screen.getByText('დავიწყებული სესია არ ჩაითვალა')).toBeVisible()
    expect(screen.queryByText('დროულად')).not.toBeInTheDocument()
  })
  it('warns before a night finish that would lock clock-in, only inside the window', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const confirmation = (secondsUntilWindow: number) => (
      <ModalProvider>
        <FinishWorkConfirmation
          oldSession={false}
          workedSeconds={3600}
          clockStartedAt={0}
          remainingSeconds={0}
          nightLock={{
            serverNow: '2026-11-04T19:59:00.000Z',
            secondsUntilWindow,
            timezone: 'Asia/Tbilisi',
          }}
          finish={calls.finish}
          submitting={{ current: false }}
        />
      </ModalProvider>
    )
    const lockText = /სამუშაოს ხელახლა დაწყებას 3 საათის განმავლობაში/
    const { unmount } = render(confirmation(60))
    // 23:59: finishing now locks nothing.
    expect(screen.queryByText(lockText)).not.toBeInTheDocument()
    // The modal stays open past midnight: the warning appears with the live end time.
    act(() => vi.advanceTimersByTime(61_000))
    expect(screen.getByText(lockText)).toHaveTextContent('03:00-მდე')
    unmount()
  })
  it('keeps the timer mounted and resynchronizes without double-counting when a new server sample arrives', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const client = new QueryClient()
    const initial = working()
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <ModalProvider>
          <AttendanceClock overview={initial} actorId="employee" compact />
        </ModalProvider>
      </QueryClientProvider>,
    )
    const timer = screen.getByRole('timer', { name: 'ნამუშევარი დრო' })
    expect(timer).toHaveTextContent('01:00:00')
    act(() => vi.advanceTimersByTime(5000))
    expect(timer).toHaveTextContent('01:00:05')

    const refreshed = working()
    refreshed.serverNow = '2026-11-04T07:01:00.000Z'
    refreshed.today!.seconds = 3660
    rerender(
      <QueryClientProvider client={client}>
        <ModalProvider>
          <AttendanceClock overview={refreshed} actorId="employee" compact />
        </ModalProvider>
      </QueryClientProvider>,
    )
    expect(screen.getByRole('timer', { name: 'ნამუშევარი დრო' })).toBe(timer)
    expect(timer).toHaveTextContent('01:01:00')
    act(() => vi.advanceTimersByTime(2000))
    expect(timer).toHaveTextContent('01:01:02')
  })
  it('renders NumberFlow on the initial client render once its custom element is defined', () => {
    vi.spyOn(customElements, 'get').mockImplementation((name) =>
      name === 'number-flow-react' ? HTMLElement : undefined,
    )
    const { container } = render(
      <ChartStatFlow
        value={7}
        label="წამი"
        formatOptions={{ minimumIntegerDigits: 2, maximumFractionDigits: 0 }}
      />,
    )
    expect(container.querySelector('[data-number-flow]')).toHaveTextContent('7')
  })
})
