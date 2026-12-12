import { inflateRawSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readActorFromHeaders } from '#/lib/auth/session.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  livePayrollPdfResponse,
  livePayrollXlsxResponse,
} from './live-payroll-export.server'
import { readLivePayrollExport } from './live-payroll.service.server'
import type { Actor } from '#/lib/authorization/actor'
import type { LivePayrollRow } from '../live-payroll.types'
import type { LivePayrollExport } from './live-payroll.service.server'

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/lib/auth/session.server', () => ({ readActorFromHeaders: vi.fn() }))
vi.mock('./live-payroll.service.server', () => ({
  readLivePayrollExport: vi.fn(),
}))
vi.mock('./attendance-payroll.service.server', () => ({
  AttendancePayrollError: class extends Error {},
}))

const accountant: Actor = {
  id: 'accountant',
  name: 'ბუღალტერი',
  email: null,
  emailVerified: false,
  roles: ['accountant'],
}

const breakdown = {
  standardSeconds: 0,
  standardAmountMinor: 0,
  fulfilledShiftDays: 0,
  scheduledShiftDays: 0,
  scheduledShiftSeconds: 0,
  eveningSeconds: 0,
  eveningAmountMinor: 0,
  nightSeconds: 0,
  nightAmountMinor: 0,
  restDaySeconds: 0,
  restDayAmountMinor: 0,
  gpsSeconds: 0,
  gpsAmountMinor: 0,
  pendingGpsSeconds: 0,
  pendingGpsAmountMinor: 0,
  gpsWaitingCount: 0,
  totalWorkedSeconds: 36 * 3600,
  totalEarnedMinor: 0,
  fixedBaseNeedsConfirmation: false,
}

const employee: LivePayrollRow = {
  userId: 'employee',
  employeeName: 'ნინო მაისურაძე',
  salaryKind: 'monthly',
  hasMixedSalaryKinds: false,
  proratedFixedMinor: 150000,
  autoRestDayBonusEnabled: false,
  restDayClockInAllowed: true,
  autoBonusMinor: 0,
  hourlyCalculatedMinor: 0,
  hourlyPayableSeconds: 0,
  breakdown,
  needsReviewCount: 0,
  totalItems: 0,
  employment: 'confirmed',
  salaryMinor: 150000,
  attendanceBonusMinor: 0,
  adjustments: {
    bonusMinor: 10000,
    premiumMinor: 12000,
    fineMinor: 3000,
    undatedCount: 0,
  },
  totalMinor: 169000,
  needsAttention: false,
}

const report = (
  overrides: Partial<LivePayrollExport> = {},
): LivePayrollExport => ({
  month: '2026-12',
  period: 'all',
  inProgress: true,
  rows: Array.from({ length: 40 }, (_, index) => ({
    ...employee,
    userId: `employee-${index}`,
    employeeName: `${employee.employeeName} ${index + 1}`,
  })),
  canReadPayroll: true,
  rates: {} as LivePayrollExport['rates'],
  exportedOn: '2026-12-11',
  ...overrides,
})

const request = (format: 'pdf' | 'xlsx', query = '') =>
  new Request(`http://localhost/api/payroll/monthly-${format}?${query}`)

function unzipEntries(buffer: Buffer) {
  const files = new Map<string, string>()
  let offset = 0
  while (
    offset + 30 <= buffer.length &&
    buffer.readUInt32LE(offset) === 0x04034b50
  ) {
    const compressedSize = buffer.readUInt32LE(offset + 18)
    const nameLength = buffer.readUInt16LE(offset + 26)
    const extraLength = buffer.readUInt16LE(offset + 28)
    const name = buffer
      .subarray(offset + 30, offset + 30 + nameLength)
      .toString('utf8')
    const start = offset + 30 + nameLength + extraLength
    files.set(
      name,
      inflateRawSync(buffer.subarray(start, start + compressedSize)).toString(
        'utf8',
      ),
    )
    offset = start + compressedSize
  }
  return files
}

afterEach(() => vi.resetAllMocks())

describe.each([
  ['pdf', livePayrollPdfResponse],
  ['xlsx', livePayrollXlsxResponse],
] as const)('%s export access', (format, respond) => {
  it('rejects anonymous and malformed requests before reading salaries', async () => {
    vi.mocked(readActorFromHeaders).mockResolvedValueOnce(null)
    const anonymous = await respond(request(format, 'month=2026-12'))
    expect(anonymous.status).toBe(401)
    expect(anonymous.headers.get('Cache-Control')).toBe('private, no-store')

    vi.mocked(readActorFromHeaders).mockResolvedValueOnce(accountant)
    const invalid = await respond(request(format, 'month=2026-13'))
    expect(invalid.status).toBe(400)
    expect(await invalid.text()).toBe('აირჩიეთ სწორი თვე.')

    vi.mocked(readActorFromHeaders).mockResolvedValueOnce(accountant)
    expect((await respond(request(format, 'period=third'))).status).toBe(400)
    expect(readLivePayrollExport).not.toHaveBeenCalled()
  })

  it('returns a Georgian 403 when the service denies the export', async () => {
    vi.mocked(readActorFromHeaders).mockResolvedValue(accountant)
    vi.mocked(readLivePayrollExport).mockRejectedValue(new AuthorizationError())
    const response = await respond(request(format, 'month=2026-12'))
    expect(response.status).toBe(403)
    expect(await response.text()).toBe('ხელფასების ექსპორტის უფლება არ გაქვთ.')
  })
})

it('passes the month, half and table filters to the service', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValue(accountant)
  vi.mocked(readLivePayrollExport).mockResolvedValue(
    report({ period: 'first', rows: [employee] }),
  )
  await livePayrollXlsxResponse(
    request(
      'xlsx',
      'month=2026-12&period=first&q=ნინო&onlyFlagged=true&page=3',
    ),
  )
  expect(readLivePayrollExport).toHaveBeenCalledWith(accountant, {
    month: '2026-12',
    period: 'first',
    q: 'ნინო',
    onlyFlagged: true,
  })
  // Building the first workbook of a run loads the spreadsheet library, which is slow under load.
}, 15000)

it('downloads every row as a private, multipage PDF with the Georgian font', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValue(accountant)
  vi.mocked(readLivePayrollExport).mockResolvedValue(report())

  const response = await livePayrollPdfResponse(
    request('pdf', 'month=2026-12&period=all'),
  )
  expect(response.status).toBe(200)
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  expect(response.headers.get('Content-Type')).toBe('application/pdf')
  expect(response.headers.get('Content-Disposition')).toBe(
    'attachment; filename="salaries-2026-12-all.pdf"',
  )
  const pdf = Buffer.from(await response.arrayBuffer()).toString('latin1')
  expect(pdf).toMatch(/^%PDF-/)
  expect(pdf).toContain('/FontFile2')
  expect(pdf.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1)
  expect(pdf.trimEnd()).toMatch(/%%EOF$/)
}, 15000)

it('renders one page for a half and for an empty result', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValue(accountant)
  for (const rows of [[employee], []]) {
    vi.mocked(readLivePayrollExport).mockResolvedValueOnce(
      report({ period: 'second', rows }),
    )
    const response = await livePayrollPdfResponse(
      request('pdf', 'month=2026-12&period=second'),
    )
    expect(response.headers.get('Content-Disposition')).toBe(
      'attachment; filename="salaries-2026-12-second.pdf"',
    )
    const pdf = Buffer.from(await response.arrayBuffer()).toString('latin1')
    expect(pdf.match(/\/Type \/Page\b/g)?.length).toBe(1)
  }
}, 15000)

it('downloads an Excel workbook with the period, escaped names, durations and SUM totals', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValue(accountant)
  vi.mocked(readLivePayrollExport).mockResolvedValue(
    report({
      period: 'first',
      inProgress: false,
      rows: [
        { ...employee, employeeName: 'გიორგი & <ტესტი>' },
        {
          ...employee,
          userId: 'no-salary',
          employeeName: 'დათო კვიციანი',
          salaryKind: null,
          salaryMinor: null,
          totalMinor: null,
          needsAttention: true,
          adjustments: {
            bonusMinor: 0,
            premiumMinor: 0,
            fineMinor: 0,
            undatedCount: 0,
          },
        },
      ],
    }),
  )

  const response = await livePayrollXlsxResponse(
    request('xlsx', 'month=2026-12&period=first'),
  )
  expect(response.headers.get('Content-Type')).toBe(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  expect(response.headers.get('Content-Disposition')).toBe(
    'attachment; filename="salaries-2026-12-first.xlsx"',
  )
  const buffer = Buffer.from(await response.arrayBuffer())
  expect(buffer.subarray(0, 2).toString('ascii')).toBe('PK')
  const files = unzipEntries(buffer)
  expect([...files.keys()]).toEqual([
    '[Content_Types].xml',
    '_rels/.rels',
    'xl/workbook.xml',
    'xl/_rels/workbook.xml.rels',
    'xl/styles.xml',
    'xl/worksheets/sheet1.xml',
  ])
  const sheet = files.get('xl/worksheets/sheet1.xml') ?? ''
  expect(sheet).toContain('დეკემბერი 2026')
  expect(sheet).toContain('პერიოდი: 1/2 (1-15 რიცხვი)')
  // A row waits for a decision, so the ended month is still preliminary.
  expect(sheet).toContain('წინასწარი: თანხები შეიძლება შეიცვალოს')
  expect(sheet).toContain('გიორგი &amp; &lt;ტესტი&gt;')
  expect(sheet).toContain('<v>1.5</v>')
  expect(sheet).toContain('<f>SUM(D5:D6)</f><v>1500.00</v>')
  expect(sheet).toContain('<f>SUM(H5:H6)</f><v>1690.00</v>')
  expect(sheet).toContain('ჯამში არ შედის: 1')
  expect(sheet).toContain('state="frozen"')
  expect(files.get('xl/styles.xml')).toContain('[h]:mm:ss')
}, 15000)
