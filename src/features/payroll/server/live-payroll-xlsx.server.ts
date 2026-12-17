import '@tanstack/react-start/server-only'
import { APP_NAME } from '#/lib/app'
import { formatGeorgianMonth } from '#/lib/date-format'
import {
  isLivePayrollExportPreliminary,
  livePayrollExportLines,
  livePayrollExportPeriodLabels,
  livePayrollExportTotals,
} from '../live-payroll-export.rules'
import { buildZip } from './xlsx-zip.server'
import type { LivePayrollExportLine } from '../live-payroll-export.rules'
import type { LivePayrollExport } from './live-payroll.service.server'

function stripXmlControlChars(value: string) {
  let result = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code === 0x09 || code === 0x0a || code === 0x0d || code >= 0x20)
      result += char
  }
  return result
}

function escapeXml(value: string) {
  return stripXmlControlChars(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function columnLetter(index: number) {
  let n = index + 1
  let result = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    result = String.fromCharCode(65 + rem) + result
    n = Math.floor((n - 1) / 26)
  }
  return result
}

/** Approximate Excel width units; Georgian letters are wider than Latin ones. */
function excelTextWidth(text: string, bold = false) {
  let width = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code >= 0x10a0 && code <= 0x10ff) width += 1.22
    else if (code >= 0x41 && code <= 0x5a) width += 1.08
    else if ((code >= 0x30 && code <= 0x39) || char === ' ' || char === '-')
      width += 0.96
    else width += 1.02
  }
  return bold ? width * 1.12 : width
}

function textCell(ref: string, value: string, style: number) {
  const escaped = escapeXml(value)
  const preserve =
    escaped.startsWith(' ') || escaped.endsWith(' ')
      ? ' xml:space="preserve"'
      : ''
  return `<c r="${ref}" t="inlineStr" s="${style}"><is><t${preserve}>${escaped}</t></is></c>`
}

function moneyCell(ref: string, minor: number, style: number) {
  return `<c r="${ref}" s="${style}"><v>${(minor / 100).toFixed(2)}</v></c>`
}

/** Excel stores durations as fractions of a day; `[h]:mm:ss` shows hours past 24. */
function durationCell(ref: string, seconds: number, style: number) {
  return `<c r="${ref}" s="${style}"><v>${seconds / 86_400}</v></c>`
}

function formulaCell(
  ref: string,
  formula: string,
  cached: string,
  style: number,
) {
  return `<c r="${ref}" s="${style}"><f>${formula}</f><v>${cached}</v></c>`
}

function emptyCell(ref: string, style: number) {
  return `<c r="${ref}" s="${style}"/>`
}

const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`

const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`

// Fonts: 0 body, 1 header, 2 bold, 3 bold red, 4 muted, 5 title.
// Fills: 2 header, 3 zebra, 4 totals. Borders: 1 row divider, 2 totals.
// Number formats: 164 money, 165 duration.
const cellXfs = [
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  ...(['left', 'right'] as const).map(
    (align) =>
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`,
  ),
  // Body cells: [numFmt, font, align] pairs, each plain then zebra.
  ...(
    [
      [0, 0, 'left'],
      [164, 0, 'right'],
      [164, 4, 'right'],
      [164, 2, 'right'],
      [164, 3, 'right'],
      [165, 0, 'right'],
      [0, 4, 'left'],
    ] as const
  ).flatMap(([numFmt, font, align]) =>
    [0, 3].map(
      (fill) =>
        `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center"/></xf>`,
    ),
  ),
  // Totals row: text, money, fine, duration.
  ...(
    [
      [0, 2, 'left'],
      [164, 2, 'right'],
      [164, 3, 'right'],
      [165, 2, 'right'],
    ] as const
  ).map(
    ([numFmt, font, align]) =>
      `<xf numFmtId="${numFmt}" fontId="${font}" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center"/></xf>`,
  ),
  '<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
  '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
]

const style = {
  headerLeft: 1,
  headerRight: 2,
  text: (zebra: boolean) => (zebra ? 4 : 3),
  money: (zebra: boolean) => (zebra ? 6 : 5),
  moneyMuted: (zebra: boolean) => (zebra ? 8 : 7),
  moneyBold: (zebra: boolean) => (zebra ? 10 : 9),
  moneyFine: (zebra: boolean) => (zebra ? 12 : 11),
  duration: (zebra: boolean) => (zebra ? 14 : 13),
  status: (zebra: boolean) => (zebra ? 16 : 15),
  totalsText: 17,
  totalsMoney: 18,
  totalsFine: 19,
  totalsDuration: 20,
  title: 21,
  meta: 22,
} as const

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
    <numFmt numFmtId="165" formatCode="[h]:mm:ss"/>
  </numFmts>
  <fonts count="6">
    <font><sz val="11"/><color rgb="FF18181B"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF18181B"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/></font>
    <font><sz val="11"/><color rgb="FF71717A"/><name val="Calibri"/></font>
    <font><b/><sz val="15"/><color rgb="FF18181B"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF27272A"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFAFAFA"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF0F0F2"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top/><bottom style="thin"><color rgb="FFECECEF"/></bottom><diagonal/></border>
    <border><left/><right/><top style="medium"><color rgb="FF27272A"/></top><bottom style="thin"><color rgb="FFD4D4D8"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="${cellXfs.length}">
    ${cellXfs.join('\n    ')}
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`

type Column = {
  label: string
  align: 'left' | 'right'
  /** Text used to size the column; amounts are measured as formatted numbers. */
  measure: (line: LivePayrollExportLine) => string
}

const formatNumber = (minor: number) =>
  (minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })

const columns: Column[] = [
  { label: 'თანამშრომელი', align: 'left', measure: (l) => l.employeeName },
  { label: 'ხელფასის ტიპი', align: 'left', measure: (l) => l.salaryKind },
  { label: 'ნამუშევარი დრო', align: 'right', measure: () => '000:00:00' },
  {
    label: 'ხელფასი (₾)',
    align: 'right',
    measure: (l) => formatNumber(l.salaryMinor ?? 0),
  },
  {
    label: 'მივლინება (₾)',
    align: 'right',
    measure: (l) => formatNumber(l.businessTripMinor),
  },
  {
    label: 'ბონუსები (₾)',
    align: 'right',
    measure: (l) => formatNumber(l.bonusMinor),
  },
  {
    label: 'პრემიები (₾)',
    align: 'right',
    measure: (l) => formatNumber(l.premiumMinor),
  },
  {
    label: 'ჯარიმები (₾)',
    align: 'right',
    measure: (l) => formatNumber(l.fineMinor),
  },
  {
    label: 'ჯამი (₾)',
    align: 'right',
    measure: (l) => formatNumber(l.totalMinor ?? 0),
  },
  { label: 'სტატუსი', align: 'left', measure: (l) => l.status },
]

/** Title and period, then one row per employee and a totals row with live SUM formulas. */
export function buildLivePayrollXlsx(report: LivePayrollExport): Buffer {
  const lines = livePayrollExportLines(report.rows, report.inProgress)
  const totals = livePayrollExportTotals(lines)
  const month = formatGeorgianMonth(report.month)
  const periodLabel = livePayrollExportPeriodLabels[report.period]
  const preliminary = isLivePayrollExportPreliminary(
    report.rows,
    report.inProgress,
  )
  const headerRow = 4
  const firstDataRow = headerRow + 1
  const lastDataRow = headerRow + lines.length

  const widths = columns.map((column) => excelTextWidth(column.label, true))
  const track = (index: number, text: string, bold = false) => {
    widths[index] = Math.max(widths[index], excelTextWidth(text, bold))
  }

  const rows: string[] = [
    `<row r="1" ht="24" customHeight="1">${textCell('A1', `${APP_NAME} | თვის ხელფასები | ${month}`, style.title)}</row>`,
    `<row r="2" ht="18" customHeight="1">${textCell(
      'A2',
      [
        `პერიოდი: ${periodLabel}`,
        `ექსპორტის თარიღი: ${report.exportedOn}`,
        'ვალუტა: GEL (₾)',
        preliminary
          ? 'წინასწარი: თანხები შეიძლება შეიცვალოს'
          : 'თვე დასრულებულია და გადამოწმებულია',
      ].join(' | '),
      style.meta,
    )}</row>`,
    `<row r="${headerRow}" ht="26" customHeight="1">${columns
      .map((column, index) =>
        textCell(
          `${columnLetter(index)}${headerRow}`,
          column.label,
          column.align === 'left' ? style.headerLeft : style.headerRight,
        ),
      )
      .join('')}</row>`,
  ]

  lines.forEach((line, index) => {
    const row = firstDataRow + index
    const zebra = index % 2 === 1
    const ref = (column: number) => `${columnLetter(column)}${row}`
    const amount = (column: number, minor: number, fine = false) =>
      minor === 0
        ? moneyCell(ref(column), 0, style.moneyMuted(zebra))
        : moneyCell(
            ref(column),
            minor,
            fine ? style.moneyFine(zebra) : style.money(zebra),
          )
    columns.forEach((column, columnIndex) =>
      track(columnIndex, column.measure(line)),
    )
    rows.push(
      `<row r="${row}" ht="21" customHeight="1">${[
        textCell(ref(0), line.employeeName, style.text(zebra)),
        textCell(ref(1), line.salaryKind, style.text(zebra)),
        durationCell(ref(2), line.workedSeconds, style.duration(zebra)),
        line.salaryMinor === null
          ? emptyCell(ref(3), style.moneyMuted(zebra))
          : amount(3, line.salaryMinor),
        amount(4, line.businessTripMinor),
        amount(5, line.bonusMinor),
        amount(6, line.premiumMinor),
        amount(7, line.fineMinor, true),
        line.totalMinor === null
          ? emptyCell(ref(8), style.moneyMuted(zebra))
          : moneyCell(
              ref(8),
              line.totalMinor,
              line.totalMinor < 0
                ? style.moneyFine(zebra)
                : style.moneyBold(zebra),
            ),
        textCell(ref(9), line.status, style.status(zebra)),
      ].join('')}</row>`,
    )
  })

  if (lines.length) {
    const row = lastDataRow + 1
    const sum = (column: number, cached: string, cellStyle: number) => {
      const letter = columnLetter(column)
      return formulaCell(
        `${letter}${row}`,
        `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`,
        cached,
        cellStyle,
      )
    }
    const money = (column: number, minor: number, fine = false) =>
      sum(
        column,
        (minor / 100).toFixed(2),
        fine && minor > 0 ? style.totalsFine : style.totalsMoney,
      )
    const label = `სულ (${lines.length})`
    track(0, label, true)
    rows.push(
      `<row r="${row}" ht="24" customHeight="1">${[
        textCell(`A${row}`, label, style.totalsText),
        emptyCell(`B${row}`, style.totalsText),
        sum(2, String(totals.workedSeconds / 86_400), style.totalsDuration),
        money(3, totals.salaryMinor),
        money(4, totals.businessTripMinor),
        money(5, totals.bonusMinor),
        money(6, totals.premiumMinor),
        money(7, totals.fineMinor, true),
        money(8, totals.totalMinor),
        textCell(
          `J${row}`,
          totals.missingTotalCount
            ? `ჯამში არ შედის: ${totals.missingTotalCount}`
            : '',
          style.totalsText,
        ),
      ].join('')}</row>`,
    )
  } else {
    rows.push(
      `<row r="${firstDataRow}" ht="21" customHeight="1">${textCell(`A${firstDataRow}`, 'შესაბამისი ჩანაწერი არ მოიძებნა', style.meta)}</row>`,
    )
  }

  // Padding keeps Georgian text and formatted numbers from being clipped.
  const colsXml = widths
    .map((measured, index) => {
      const width = Math.min(
        index === columns.length - 1 ? 60 : 44,
        Math.max(12, Math.ceil(measured + 4.5)),
      )
      return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
    })
    .join('')
  const lastRow = lines.length ? lastDataRow + 1 : firstDataRow
  const sheetName = escapeXml(`ხელფასები ${report.month} ${report.period}`)

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${sheetName}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <dimension ref="A1:${columnLetter(columns.length - 1)}${lastRow}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="${headerRow}" topLeftCell="A${firstDataRow}" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="21"/>
  <cols>${colsXml}</cols>
  <sheetData>${rows.join('')}</sheetData>
  <pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`

  return buildZip([
    { name: '[Content_Types].xml', content: Buffer.from(contentTypesXml) },
    { name: '_rels/.rels', content: Buffer.from(rootRelsXml) },
    { name: 'xl/workbook.xml', content: Buffer.from(workbookXml) },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: Buffer.from(workbookRelsXml),
    },
    { name: 'xl/styles.xml', content: Buffer.from(stylesXml) },
    { name: 'xl/worksheets/sheet1.xml', content: Buffer.from(sheetXml) },
  ])
}
