import '@tanstack/react-start/server-only'
import { deflateRawSync } from 'node:zlib'
import {
  formatPayrollMonth,
  formatPlannedPayoutDate,
  monthlyPayrollColumns,
  monthlyPayrollExportStages,
  monthlyPayrollPeriodLabels,
  monthlyPayrollRemainingMinor,
  monthlyPayrollStageDateLabel,
} from '../monthly.rules'
import type { MonthlyDirectory } from '../monthly.types'

type ZipEntry = { name: string; content: Buffer }

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buffer: Buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function buildZip(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8')
    const compressed = deflateRawSync(entry.content)
    const crc = crc32(entry.content)

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0) // Local file header signature
    localHeader.writeUInt16LE(20, 4) // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6) // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8) // Compression method: deflate
    localHeader.writeUInt16LE(0, 10) // Mod time
    localHeader.writeUInt16LE(0x5421, 12) // Mod date
    localHeader.writeUInt32LE(crc, 14)
    localHeader.writeUInt32LE(compressed.length, 18)
    localHeader.writeUInt32LE(entry.content.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localParts.push(localHeader, nameBuf, compressed)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0) // Central directory signature
    centralHeader.writeUInt16LE(20, 4) // Version made by
    centralHeader.writeUInt16LE(20, 6) // Version needed
    centralHeader.writeUInt16LE(0x0800, 8) // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10) // Deflate
    centralHeader.writeUInt16LE(0, 12) // Mod time
    centralHeader.writeUInt16LE(0x5421, 14) // Mod date
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(compressed.length, 20)
    centralHeader.writeUInt32LE(entry.content.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt16LE(0, 34)
    centralHeader.writeUInt16LE(0, 36)
    centralHeader.writeUInt32LE(0, 38)
    centralHeader.writeUInt32LE(offset, 42)

    centralParts.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + compressed.length
  }

  const centralDir = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0) // End of central directory signature
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralDir, eocd])
}

function stripXmlControlChars(value: string) {
  let result = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code === 0x09 || code === 0x0a || code === 0x0d || code >= 0x20) {
      result += char
    }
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

function excelTextWidth(text: string, bold = false) {
  let width = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code >= 0x10a0 && code <= 0x10ff) {
      width += 1.22
    } else if (code >= 0x41 && code <= 0x5a) {
      width += 1.08
    } else if ((code >= 0x30 && code <= 0x39) || char === ' ' || char === '-') {
      width += 0.96
    } else {
      width += 1.02
    }
  }
  return bold ? width * 1.12 : width
}

function formatDisplayedNumber(minor: number) {
  const sign = minor < 0 ? '-' : ''
  const abs = Math.abs(minor)
  const whole = String(Math.floor(abs / 100)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ',',
  )
  return `${sign}${whole}.${String(abs % 100).padStart(2, '0')}`
}

function stringCell(ref: string, value: string, style: number) {
  const escaped = escapeXml(value)
  const preserve =
    escaped.startsWith(' ') || escaped.endsWith(' ')
      ? ' xml:space="preserve"'
      : ''
  return `<c r="${ref}" t="inlineStr" s="${style}"><is><t${preserve}>${escaped}</t></is></c>`
}

function numberCell(ref: string, minor: number, style: number) {
  return `<c r="${ref}" s="${style}"><v>${(minor / 100).toFixed(2)}</v></c>`
}

function formulaCell(
  ref: string,
  formula: string,
  cachedMinor: number,
  style: number,
) {
  return `<c r="${ref}" s="${style}"><f>${formula}</f><v>${(cachedMinor / 100).toFixed(2)}</v></c>`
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

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
  </numFmts>
  <fonts count="6">
    <font><sz val="11"/><color rgb="FF18181B"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF18181B"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF166534"/><name val="Calibri"/></font>
    <font><sz val="11"/><color rgb="FF71717A"/><name val="Calibri"/></font>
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
  <cellXfs count="23">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="3" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="3" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`

const styleIndex = {
  headerLeft: 1,
  headerRight: 2,
  headerCenter: 3,
  textLeft: (zebra: boolean) => (zebra ? 5 : 4),
  textCenter: (zebra: boolean) => (zebra ? 7 : 6),
  amount: (zebra: boolean) => (zebra ? 9 : 8),
  amountMuted: (zebra: boolean) => (zebra ? 11 : 10),
  amountBold: (zebra: boolean) => (zebra ? 13 : 12),
  amountFine: (zebra: boolean) => (zebra ? 15 : 14),
  amountPaid: (zebra: boolean) => (zebra ? 17 : 16),
  totalsLeft: 18,
  totalsCenter: 19,
  totalsAmount: 20,
  totalsFine: 21,
  totalsPaid: 22,
} as const

export function buildMonthlyPayrollXlsx(report: MonthlyDirectory): Buffer {
  const columns = monthlyPayrollColumns(report.period)
  const stages = monthlyPayrollExportStages(report)
  const split = report.paymentWindows.some((window) => window.stage === 'first')
  const periodLabel = monthlyPayrollPeriodLabels[report.period]
  const formattedMonth = formatPayrollMonth(report.month)

  const headerDefs = [
    { label: 'თანამშრომელი', style: styleIndex.headerLeft },
    { label: 'სახელფასო თვე', style: styleIndex.headerCenter },
    { label: 'პერიოდი', style: styleIndex.headerLeft },
    ...columns.map(([, label]) => ({
      label: label.replace('(', ' ('),
      style: styleIndex.headerRight,
    })),
    { label: 'გაცემული თანხა', style: styleIndex.headerRight },
    { label: 'დარჩენილი', style: styleIndex.headerRight },
    ...stages.map(([stage]) => ({
      label: monthlyPayrollStageDateLabel(stage, split, stages.length),
      style: styleIndex.headerCenter,
    })),
  ]

  const maxWidths = headerDefs.map((col) => excelTextWidth(col.label, true))
  const trackWidth = (colIdx: number, text: string, bold = false) => {
    const measured = excelTextWidth(text, bold)
    if (measured > maxWidths[colIdx]) maxWidths[colIdx] = measured
  }

  const rowXmls: string[] = []

  // Row 1: Table header.
  const headerCells = headerDefs.map((col, idx) =>
    stringCell(`${columnLetter(idx)}1`, col.label, col.style),
  )
  rowXmls.push(
    `<row r="1" ht="26" customHeight="1">${headerCells.join('')}</row>`,
  )

  // Track totals across all numeric columns (amount columns + paid + remaining).
  const numericColsCount = columns.length + 2
  const numericTotals = Array.from({ length: numericColsCount }, () => ({
    sum: 0,
    count: 0,
  }))

  // Data rows.
  report.records.forEach((row, index) => {
    const excelRow = index + 2
    const zebra = index % 2 === 1
    const cells: string[] = []
    let colIdx = 0

    const employeeName = row.employeeName.replace(/\s+/gu, ' ')
    trackWidth(colIdx, employeeName)
    cells.push(
      stringCell(
        `${columnLetter(colIdx++)}${excelRow}`,
        employeeName,
        styleIndex.textLeft(zebra),
      ),
    )

    trackWidth(colIdx, formattedMonth)
    cells.push(
      stringCell(
        `${columnLetter(colIdx++)}${excelRow}`,
        formattedMonth,
        styleIndex.textCenter(zebra),
      ),
    )

    trackWidth(colIdx, periodLabel)
    cells.push(
      stringCell(
        `${columnLetter(colIdx++)}${excelRow}`,
        periodLabel,
        styleIndex.textLeft(zebra),
      ),
    )

    columns.forEach(([key], idx) => {
      const value = row[key]
      const ref = `${columnLetter(colIdx)}${excelRow}`
      if (value === null) {
        cells.push(emptyCell(ref, styleIndex.amountMuted(zebra)))
      } else {
        numericTotals[idx].sum += value
        numericTotals[idx].count++
        const isBold =
          (key === 'fineMinor' && value > 0) ||
          (key === 'totalMinor' && value > 0)
        trackWidth(colIdx, formatDisplayedNumber(value), isBold)
        const style =
          key === 'fineMinor' && value > 0
            ? styleIndex.amountFine(zebra)
            : key === 'totalMinor' && value > 0
              ? styleIndex.amountBold(zebra)
              : value === 0
                ? styleIndex.amountMuted(zebra)
                : styleIndex.amount(zebra)
        cells.push(numberCell(ref, value, style))
      }
      colIdx++
    })

    // Paid column.
    const paidIdx = columns.length
    const paidRef = `${columnLetter(colIdx)}${excelRow}`
    if (row.paidMinor === null) {
      cells.push(emptyCell(paidRef, styleIndex.amountMuted(zebra)))
    } else {
      numericTotals[paidIdx].sum += row.paidMinor
      numericTotals[paidIdx].count++
      const isPaid = row.paidMinor > 0
      trackWidth(colIdx, formatDisplayedNumber(row.paidMinor), isPaid)
      cells.push(
        numberCell(
          paidRef,
          row.paidMinor,
          isPaid ? styleIndex.amountPaid(zebra) : styleIndex.amountMuted(zebra),
        ),
      )
    }
    colIdx++

    // Remaining column.
    const remainingIdx = columns.length + 1
    const remaining = monthlyPayrollRemainingMinor(row)
    const remainingRef = `${columnLetter(colIdx)}${excelRow}`
    if (remaining === null) {
      cells.push(emptyCell(remainingRef, styleIndex.amountMuted(zebra)))
    } else {
      numericTotals[remainingIdx].sum += remaining
      numericTotals[remainingIdx].count++
      trackWidth(colIdx, formatDisplayedNumber(remaining))
      cells.push(
        numberCell(
          remainingRef,
          remaining,
          remaining === 0
            ? styleIndex.amountMuted(zebra)
            : styleIndex.amount(zebra),
        ),
      )
    }
    colIdx++

    // Planned dates.
    for (const [stage] of stages) {
      const planned = formatPlannedPayoutDate(row.payoutDates[stage])
      const ref = `${columnLetter(colIdx)}${excelRow}`
      if (planned) {
        trackWidth(colIdx, planned)
        cells.push(stringCell(ref, planned, styleIndex.textCenter(zebra)))
      } else {
        cells.push(emptyCell(ref, styleIndex.textCenter(zebra)))
      }
      colIdx++
    }

    rowXmls.push(
      `<row r="${excelRow}" ht="21" customHeight="1">${cells.join('')}</row>`,
    )
  })

  // Totals footer row when records exist.
  if (report.records.length > 0) {
    const totalsRowNum = report.records.length + 2
    const lastDataRow = report.records.length + 1
    const cells: string[] = []
    let colIdx = 0

    const totalsLabel = `სულ (${report.records.length})`
    trackWidth(colIdx, totalsLabel, true)
    cells.push(
      stringCell(
        `${columnLetter(colIdx++)}${totalsRowNum}`,
        totalsLabel,
        styleIndex.totalsLeft,
      ),
    )
    cells.push(
      emptyCell(
        `${columnLetter(colIdx++)}${totalsRowNum}`,
        styleIndex.totalsCenter,
      ),
    )
    cells.push(
      emptyCell(
        `${columnLetter(colIdx++)}${totalsRowNum}`,
        styleIndex.totalsLeft,
      ),
    )

    columns.forEach(([key], idx) => {
      const col = columnLetter(colIdx)
      const ref = `${col}${totalsRowNum}`
      const { sum, count } = numericTotals[idx]
      if (count === 0) {
        cells.push(emptyCell(ref, styleIndex.totalsAmount))
      } else {
        trackWidth(colIdx, formatDisplayedNumber(sum), true)
        const style =
          key === 'fineMinor' && sum > 0
            ? styleIndex.totalsFine
            : styleIndex.totalsAmount
        cells.push(
          formulaCell(ref, `SUM(${col}2:${col}${lastDataRow})`, sum, style),
        )
      }
      colIdx++
    })

    // Totals: paid + remaining.
    for (let offset = 0; offset < 2; offset++) {
      const idx = columns.length + offset
      const col = columnLetter(colIdx)
      const ref = `${col}${totalsRowNum}`
      const { sum, count } = numericTotals[idx]
      if (count === 0) {
        cells.push(emptyCell(ref, styleIndex.totalsAmount))
      } else {
        trackWidth(colIdx, formatDisplayedNumber(sum), true)
        const style =
          offset === 0 && sum > 0
            ? styleIndex.totalsPaid
            : styleIndex.totalsAmount
        cells.push(
          formulaCell(ref, `SUM(${col}2:${col}${lastDataRow})`, sum, style),
        )
      }
      colIdx++
    }

    for (const _stage of stages) {
      cells.push(
        emptyCell(
          `${columnLetter(colIdx++)}${totalsRowNum}`,
          styleIndex.totalsCenter,
        ),
      )
    }

    rowXmls.push(
      `<row r="${totalsRowNum}" ht="24" customHeight="1">${cells.join('')}</row>`,
    )
  }

  // Add comfortable padding so Excel never clips Georgian text or formatted numbers.
  const colsXml = maxWidths
    .map((measured, idx) => {
      const width = Math.min(48, Math.max(12, Math.ceil(measured + 4.5)))
      return `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`
    })
    .join('')

  const lastCol = columnLetter(headerDefs.length - 1)
  const lastRow = Math.max(
    1,
    report.records.length + (report.records.length ? 2 : 1),
  )
  const sheetName = escapeXml(`ხელფასები ${formattedMonth}`.slice(0, 31))

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${sheetName}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastCol}${lastRow}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="21"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowXmls.join('')}</sheetData>
</worksheet>`

  return buildZip([
    {
      name: '[Content_Types].xml',
      content: Buffer.from(contentTypesXml, 'utf8'),
    },
    { name: '_rels/.rels', content: Buffer.from(rootRelsXml, 'utf8') },
    { name: 'xl/workbook.xml', content: Buffer.from(workbookXml, 'utf8') },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: Buffer.from(workbookRelsXml, 'utf8'),
    },
    { name: 'xl/styles.xml', content: Buffer.from(stylesXml, 'utf8') },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: Buffer.from(sheetXml, 'utf8'),
    },
  ])
}
