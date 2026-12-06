import { describe, expect, it } from 'vitest'
import {
  notificationDestination,
  presentNotification,
} from './notification-destination'
import type {
  NotificationRow,
  NotificationViewer,
} from './notification-destination'

it('opens the exact notified job in list details regardless of the previous map view', () => {
  const jobId = '019aac01-0000-7000-8000-000000000001'
  expect(notificationDestination({ kind: 'job', jobId }, 'actor')).toEqual({
    to: '/jobs',
    search: { pin: jobId, view: 'list' },
  })
  expect(
    notificationDestination({ kind: 'job', jobId: 'invalid' }, 'actor'),
  ).toBeNull()
})

it('opens the notified earning month in the recipient’s payroll', () => {
  expect(
    notificationDestination({ kind: 'payroll', month: '2026-11' }, 'employee'),
  ).toEqual({ to: '/payroll', search: { month: '2026-11' } })
  expect(
    notificationDestination({ kind: 'payroll', month: '2026-13' }, 'employee'),
  ).toBeNull()
  expect(
    notificationDestination(
      { kind: 'payroll', month: '2026-11', userId: 'someone-else' },
      'employee',
    ),
  ).toBeNull()
})

describe('presentNotification', () => {
  const none: NotificationViewer = {
    id: 'reader',
    manage: false,
    attendanceCompany: false,
    attendanceTeam: false,
    devices: false,
    leaveReview: false,
    complaintReview: false,
  }
  const hr: NotificationViewer = {
    ...none,
    manage: true,
    attendanceCompany: true,
    attendanceTeam: true,
    devices: true,
    leaveReview: true,
    complaintReview: true,
  }
  const team: NotificationViewer = {
    ...none,
    manage: true,
    attendanceTeam: true,
  }
  const row = (overrides: Partial<NotificationRow>): NotificationRow => ({
    title: 'შეტყობინება',
    destination: null,
    announcementId: null,
    complaintId: null,
    subjectUserId: null,
    subjectName: null,
    subjectAssigned: false,
    ...overrides,
  })
  const requestId = '019aac01-0000-7000-8000-000000000003'
  const attendance = row({
    destination: {
      kind: 'attendance',
      userId: 'employee',
      workDate: '2026-11-05',
    },
    subjectUserId: 'employee',
    subjectName: 'ნინო ბერიძე',
  })

  it.each([
    [
      'company attendance reviewer',
      attendance,
      hr,
      {
        link: {
          to: '/manage/attendance/$userId',
          params: { userId: 'employee' },
          search: { date: '2026-11-05' },
        },
        subjectName: 'ნინო ბერიძე',
      },
    ],
    [
      'assigned team reviewer',
      { ...attendance, subjectAssigned: true },
      team,
      {
        link: {
          to: '/manage/attendance/$userId',
          params: { userId: 'employee' },
          search: { date: '2026-11-05' },
        },
        subjectName: 'ნინო ბერიძე',
      },
    ],
    [
      'unassigned team reviewer',
      attendance,
      team,
      { link: null, subjectName: null },
    ],
    [
      'reader without grants',
      attendance,
      none,
      { link: null, subjectName: null },
    ],
    [
      'own attendance',
      row({
        destination: {
          kind: 'attendance',
          userId: 'reader',
          workDate: '2026-11-05',
        },
      }),
      none,
      {
        link: { to: '/timesheets', search: { month: '2026-11' } },
        subjectName: null,
      },
    ],
    [
      'own clock reminder',
      row({
        destination: { kind: 'attendance_clock', workDate: '2026-11-05' },
      }),
      none,
      { link: { to: '/attendance' }, subjectName: null },
    ],
    [
      'device approver',
      row({
        destination: { kind: 'devices' },
        subjectUserId: 'employee',
        subjectName: 'ნინო ბერიძე',
      }),
      hr,
      { link: { to: '/manage/devices' }, subjectName: 'ნინო ბერიძე' },
    ],
    [
      'former device approver',
      row({
        destination: { kind: 'devices' },
        subjectUserId: 'employee',
        subjectName: 'ნინო ბერიძე',
      }),
      { ...hr, devices: false },
      { link: null, subjectName: null },
    ],
    [
      'leave reviewer',
      row({
        destination: { kind: 'leave', requestId, review: true },
        subjectUserId: 'employee',
        subjectName: 'ნინო ბერიძე',
      }),
      hr,
      {
        link: { to: '/manage/leave', search: { requestId } },
        subjectName: 'ნინო ბერიძე',
      },
    ],
    [
      'leave requester',
      row({ destination: { kind: 'leave', requestId, review: false } }),
      none,
      { link: { to: '/leave', search: { requestId } }, subjectName: null },
    ],
    [
      'own device decision',
      row({ destination: { kind: 'security' } }),
      none,
      { link: { to: '/settings/security' }, subjectName: null },
    ],
    [
      'schedule change',
      row({ destination: { kind: 'schedule' } }),
      none,
      { link: { to: '/schedule' }, subjectName: null },
    ],
    [
      'payroll publication',
      row({ destination: { kind: 'payroll', month: '2026-11' } }),
      none,
      {
        link: { to: '/payroll', search: { month: '2026-11' } },
        subjectName: null,
      },
    ],
    [
      'announcement',
      row({ announcementId: requestId }),
      none,
      {
        link: { to: '/announcements', search: { announcementId: requestId } },
        subjectName: null,
      },
    ],
    [
      'complaint reviewer',
      row({ complaintId: requestId }),
      hr,
      {
        link: { to: '/manage/complaints', search: { complaintId: requestId } },
        subjectName: null,
      },
    ],
    [
      'complaint author',
      row({ complaintId: requestId }),
      none,
      {
        link: { to: '/complaints', search: { complaintId: requestId } },
        subjectName: null,
      },
    ],
    [
      'legacy device request for a former approver',
      row({ title: 'მოწყობილობის დადასტურება' }),
      none,
      { link: null, subjectName: null },
    ],
    [
      'legacy device request for an approver',
      row({ title: 'მოწყობილობის დადასტურება' }),
      hr,
      { link: { to: '/manage/devices' }, subjectName: null },
    ],
    [
      'unknown legacy row',
      row({ title: 'ყურადღება' }),
      hr,
      { link: null, subjectName: null },
    ],
  ])('presents %s', (_name, input, viewer, expected) => {
    expect(presentNotification(input, viewer)).toEqual(expected)
  })

  it('never names the reader back to themself', () => {
    expect(
      presentNotification({ ...attendance, subjectUserId: 'reader' }, hr)
        .subjectName,
    ).toBeNull()
  })
})
