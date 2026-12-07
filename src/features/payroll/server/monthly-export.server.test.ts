// @vitest-environment node
import { inflateRawSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { readActorFromHeaders } from '#/lib/auth/session.server'
import {
  monthlyPayrollPdfResponse,
  monthlyPayrollXlsxResponse,
} from './monthly-export.server'
import { readMonthlyPayroll } from './monthly.service.server'
import type { Actor } from '#/lib/authorization/actor'
import type { MonthlyDirectory, MonthlyDirectoryRow } from '../monthly.types'

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/lib/auth/session.server', () => ({ readActorFromHeaders: vi.fn() }))
vi.mock('./monthly.service.server', () => ({
  MonthlyPayrollError: class extends Error {},
  readMonthlyPayroll: vi.fn(),
}))

const accountant: Actor = {
  id: 'accountant',
  name: 'ბუღალტერი',
  email: null,
  emailVerified: false,
  roles: ['accountant'],
}
const employee: MonthlyDirectoryRow = {
  userId: 'employee',
  employeeName: 'ნინო მაისურაძე',
  salary: null,
  version: 1,
  status: 'draft',
  baseMinor: 123456,
  bonusMinor: 5000,
  premiumMinor: 2000,
  compensationMinor: 0,
  fineMinor: 0,
  totalMinor: 130456,
  paidMinor: 123456,
  paidAdjustments: false,
  baseNeedsConfirmation: false,
  payoutDates: {
    first: { start: '2026-11-14', end: '2026-11-16', paidOn: '2026-11-15' },
  },
  adjustmentDates: [],
}
const report: MonthlyDirectory = {
  month: '2026-11',
  period: 'all',
  entryCount: 24,
  closed: false,
  paymentWindows: [{ stage: 'first', start: '2026-11-14', end: '2026-11-16' }],
  records: Array.from({ length: 24 }, (_, index) => ({
    ...employee,
    userId: `employee-${index}`,
    employeeName: `${employee.employeeName} ${index + 1}`,
  })),
  nextPeriodChangeAt: null,
  total: 24,
  pageSize: 1000,
}
const request = (query = '', format: 'pdf' | 'xlsx' = 'pdf') =>
  new Request(`http://localhost/api/payroll/monthly-${format}?${query}`)

function unzipEntries(buffer: Buffer) {
  const files = new Map<string, string>()
  let offset = 0
  while (offset + 30 <= buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) break
    const compressedSize = buffer.readUInt32LE(offset + 18)
    const nameLen = buffer.readUInt16LE(offset + 26)
    const extraLen = buffer.readUInt16LE(offset + 28)
    const name = buffer
      .subarray(offset + 30, offset + 30 + nameLen)
      .toString('utf8')
    const dataStart = offset + 30 + nameLen + extraLen
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize)
    files.set(name, inflateRawSync(compressed).toString('utf8'))
    offset = dataStart + compressedSize
  }
  return files
}

afterEach(() => vi.resetAllMocks())

it('rejects anonymous, forbidden and invalid exports before reading payroll', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValueOnce(null)
  vi.mocked(readActorFromHeaders).mockResolvedValueOnce({
    ...accountant,
    roles: ['employee'],
  })
  vi.mocked(readActorFromHeaders).mockResolvedValueOnce(accountant)

  expect((await monthlyPayrollPdfResponse(request())).status).toBe(401)
  expect((await monthlyPayrollPdfResponse(request())).status).toBe(403)
  expect(
    (await monthlyPayrollPdfResponse(request('month=2026-13'))).status,
  ).toBe(400)
  expect(readMonthlyPayroll).not.toHaveBeenCalled()
})

it('downloads all matching rows as a private, multipage PDF with an embedded font', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValue(accountant)
  vi.mocked(readMonthlyPayroll).mockResolvedValue(report)

  const response = await monthlyPayrollPdfResponse(
    request('month=2026-11&period=all&q=employee&sort=name_desc'),
  )
  expect(readMonthlyPayroll).toHaveBeenCalledWith(
    accountant,
    {
      month: '2026-11',
      period: 'all',
      q: 'employee',
      sort: 'name_desc',
      page: 1,
    },
    true,
  )
  expect(response.status).toBe(200)
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  expect(response.headers.get('Content-Type')).toBe('application/pdf')
  expect(response.headers.get('Content-Disposition')).toBe(
    'attachment; filename="payroll-2026-11-all.pdf"',
  )
  const pdf = Buffer.from(await response.arrayBuffer()).toString('latin1')
  expect(pdf).toMatch(/^%PDF-/)
  expect(pdf).toContain('/FontFile2')
  expect(pdf.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1)
  expect(pdf.trimEnd()).toMatch(/%%EOF$/)
}, 15000)

it('generates valid single-page PDFs for installment and empty reports', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValue(accountant)
  for (const period of ['first', 'salary'] as const) {
    vi.mocked(readMonthlyPayroll).mockResolvedValueOnce({
      ...report,
      period,
      records: [employee],
      total: 1,
    })
    const response = await monthlyPayrollPdfResponse(
      request(`month=2026-11&period=${period}`),
    )
    expect(response.status).toBe(200)
    const pdf = Buffer.from(await response.arrayBuffer()).toString('latin1')
    expect(pdf).toMatch(/^%PDF-/)
    expect(pdf.match(/\/Type \/Page\b/g)?.length).toBe(1)
    expect(pdf.trimEnd()).toMatch(/%%EOF$/)
  }

  vi.mocked(readMonthlyPayroll).mockResolvedValueOnce({
    ...report,
    records: [],
    total: 0,
  })
  const emptyResponse = await monthlyPayrollPdfResponse(
    request('month=2026-11&period=all'),
  )
  expect(emptyResponse.status).toBe(200)
  const emptyPdf = Buffer.from(await emptyResponse.arrayBuffer()).toString(
    'latin1',
  )
  expect(emptyPdf.match(/\/Type \/Page\b/g)?.length).toBe(1)
}, 15000)

it('rejects unauthorized or invalid Excel exports before reading payroll', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValueOnce(null)
  vi.mocked(readActorFromHeaders).mockResolvedValueOnce({
    ...accountant,
    roles: ['employee'],
  })
  vi.mocked(readActorFromHeaders).mockResolvedValueOnce(accountant)

  expect((await monthlyPayrollXlsxResponse(request('', 'xlsx'))).status).toBe(
    401,
  )
  expect((await monthlyPayrollXlsxResponse(request('', 'xlsx'))).status).toBe(
    403,
  )
  expect(
    (await monthlyPayrollXlsxResponse(request('month=2026-13', 'xlsx'))).status,
  ).toBe(400)
  expect(readMonthlyPayroll).not.toHaveBeenCalled()
})

it('downloads a valid auto-sized Excel (.xlsx) workbook with totals and planned dates', async () => {
  vi.mocked(readActorFromHeaders).mockResolvedValue(accountant)
  vi.mocked(readMonthlyPayroll).mockResolvedValueOnce({
    ...report,
    period: 'salary',
    records: [
      {
        ...employee,
        employeeName: 'გიორგი თაქთაქიშვილი & <ტესტი>',
        baseMinor: 200000,
        fineMinor: 5000,
        totalMinor: 195000,
        paidMinor: 100000,
        payoutDates: {
          salary: { start: '2026-12-10', end: '2026-12-15' },
        },
      },
      {
        ...employee,
        userId: 'emp-2',
        employeeName: 'დათო კვიციანი',
        baseMinor: null,
        fineMinor: 0,
        totalMinor: null,
        paidMinor: null,
        payoutDates: {},
      },
    ],
    total: 2,
  })

  const response = await monthlyPayrollXlsxResponse(
    request('month=2026-11&period=salary', 'xlsx'),
  )
  expect(response.status).toBe(200)
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  expect(response.headers.get('Content-Type')).toBe(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  expect(response.headers.get('Content-Disposition')).toBe(
    'attachment; filename="payroll-2026-11-salary.xlsx"',
  )

  const buffer = Buffer.from(await response.arrayBuffer())
  expect(buffer.subarray(0, 2).toString('ascii')).toBe('PK')

  const files = unzipEntries(buffer)
  expect(files.has('[Content_Types].xml')).toBe(true)
  expect(files.has('xl/workbook.xml')).toBe(true)
  expect(files.has('xl/styles.xml')).toBe(true)

  const sheet = files.get('xl/worksheets/sheet1.xml') ?? ''
  expect(sheet).toContain('state="frozen"')
  expect(sheet).toContain('customWidth="1"')
  expect(sheet).toContain('>11-2026<')
  expect(sheet).toContain('ხელფასი (2/2)')
  expect(sheet).toContain('დარჩენილი')
  expect(sheet).toContain('დაგეგმილი თარიღი')
  expect(sheet).toContain('გიორგი თაქთაქიშვილი &amp; &lt;ტესტი&gt;')
  expect(sheet).toContain('2026-12-10 - 2026-12-15')
  expect(sheet).toContain('სულ (2)')
  expect(sheet).toContain('<f>SUM(D2:D3)</f><v>2000.00</v>')
  expect(sheet).toContain('კომპენსაციები')
  expect(sheet).toContain('<f>SUM(I2:I3)</f><v>950.00</v>')

  // Verify every column has an explicit auto-calculated width >= 12 and wide name/date columns are expanded.
  const widths = Array.from(sheet.matchAll(/<col[^>]+width="(\d+)"/g)).map(
    (m) => Number(m[1]),
  )
  expect(widths).toHaveLength(10)
  expect(widths[0]).toBeGreaterThanOrEqual(30) // Georgian full name column
  expect(widths[9]).toBeGreaterThanOrEqual(25) // Planned date range column
})
