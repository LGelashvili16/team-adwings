import '@tanstack/react-start/server-only'
import { Readable } from 'node:stream'
import { setImmediate } from 'node:timers/promises'
import PDFDocument from 'pdfkit'
import { APP_NAME } from '#/lib/app'
import { formatGeorgianMonth } from '#/lib/date-format'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import {
  isLivePayrollExportPreliminary,
  livePayrollExportLines,
  livePayrollExportPeriodLabels,
  livePayrollExportTotals,
} from '../live-payroll-export.rules'
import fontData from './fonts/NotoSansGeorgian.ttf?inline'
import type { LivePayrollExport } from './live-payroll.service.server'

const font = Buffer.from(fontData.slice(fontData.indexOf(',') + 1), 'base64')

const marginX = 36
const marginTop = 28
const footerHeight = 32
const cardHeight = 46
const cardGap = 10
const cellPadX = 6
const cellPadY = 6
const bodySize = 8.5
const headerSize = 8

const palette = {
  ink: '#18181b',
  inkSecondary: '#3f3f46',
  inkMuted: '#71717a',
  inkFaint: '#a1a1aa',
  brand: '#27272a',
  headerText: '#ffffff',
  surface: '#f7f7f7',
  zebra: '#fafafa',
  totalsBg: '#f0f0f2',
  pillBg: '#f0f0f2',
  pillBorder: '#d4d4d8',
  border: '#e4e4e7',
  rowDivider: '#ececef',
  green: '#166534',
  amber: '#92400e',
  amberBg: '#fef3c7',
  amberBorder: '#fcd34d',
  red: '#991b1b',
} as const

type Column = {
  label: string
  width: number
  align: 'left' | 'right'
  /** Body font size; the status notes are secondary and smaller. */
  size: number
}
type CellStyle = { color: string; bold?: boolean }

function formatMoney(minor: number) {
  const sign = minor < 0 ? '-' : ''
  const abs = Math.abs(minor)
  const whole = String(Math.floor(abs / 100)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ' ',
  )
  return `${sign}${whole},${String(abs % 100).padStart(2, '0')}`
}

const amountStyle = (minor: number, tone?: 'fine'): CellStyle =>
  minor === 0
    ? { color: palette.inkMuted }
    : tone === 'fine'
      ? { color: palette.red, bold: true }
      : { color: palette.ink }

/**
 * Landscape A4 salaries report: header with the month, period and status, summary cards, then
 * the table with a repeated header on each page and a totals row. Rendering yields between pages
 * and stops when the client disconnects, so a large company does not block the server.
 */
export function streamLivePayrollPdf(report: LivePayrollExport) {
  const title = 'თვის ხელფასები'
  const month = formatGeorgianMonth(report.month)
  const periodLabel = livePayrollExportPeriodLabels[report.period]
  const lines = livePayrollExportLines(report.rows, report.inProgress)
  const totals = livePayrollExportTotals(lines)
  const preliminary = isLivePayrollExportPreliminary(
    report.rows,
    report.inProgress,
  )

  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: marginTop, bottom: 0, left: marginX, right: marginX },
    bufferPages: true,
    lang: 'ka',
    info: {
      Title: `${title} - ${report.month} - ${report.period}`,
      Author: APP_NAME,
    },
  }).font(font)

  const width = doc.page.width - 2 * marginX
  const bottomLimit = doc.page.height - footerHeight - 8
  const amountWidth = 62
  const fixed = 118 + 88 + 66 + 6 * amountWidth
  const columns: Column[] = [
    { label: 'თანამშრომელი', width: 118, align: 'left', size: bodySize },
    { label: 'ხელფასის ტიპი', width: 88, align: 'left', size: bodySize },
    { label: 'ნამუშევარი\nდრო', width: 66, align: 'right', size: bodySize },
    { label: 'ხელფასი', width: amountWidth, align: 'right', size: bodySize },
    { label: 'მივლინება', width: amountWidth, align: 'right', size: bodySize },
    { label: 'ბონუსები', width: amountWidth, align: 'right', size: bodySize },
    { label: 'პრემიები', width: amountWidth, align: 'right', size: bodySize },
    { label: 'ჯარიმები', width: amountWidth, align: 'right', size: bodySize },
    { label: 'ჯამი', width: amountWidth, align: 'right', size: bodySize },
    { label: 'სტატუსი', width: width - fixed, align: 'left', size: 7.5 },
  ]
  const cellWidth = (index: number) => columns[index].width - 2 * cellPadX

  function drawText(
    text: string,
    x: number,
    yPos: number,
    size: number,
    color: string,
    options: PDFKit.Mixins.TextOptions,
    bold = false,
  ) {
    doc.fontSize(size).fillColor(color)
    // The bundled font has one weight, so bold text gets a thin outline of its own colour.
    if (bold)
      doc
        .strokeColor(color)
        .lineWidth(Math.max(0.18, size * 0.024))
        .text(text, x, yPos, { ...options, fill: true, stroke: true })
    else doc.text(text, x, yPos, options)
  }

  function measureRow(cells: string[], header = false) {
    const heights = cells.map((cell, index) =>
      doc
        .fontSize(header ? headerSize : columns[index].size)
        .heightOfString(cell || ' ', { width: cellWidth(index) }),
    )
    return {
      heights,
      height: Math.max(header ? 28 : 24, Math.max(...heights) + 2 * cellPadY),
    }
  }

  let y = marginTop

  function drawTableHeader() {
    const labels = columns.map(({ label }) => label)
    const { heights, height } = measureRow(labels, true)
    doc.save().roundedRect(marginX, y, width, height, 4).fill(palette.brand)
    doc
      .rect(marginX, y + height - 4, width, 4)
      .fill(palette.brand)
      .restore()
    let x = marginX
    columns.forEach((column, index) => {
      drawText(
        labels[index],
        x + cellPadX,
        y + (height - heights[index]) / 2,
        headerSize,
        palette.headerText,
        { width: cellWidth(index), align: column.align },
        true,
      )
      x += column.width
    })
    y += height
  }

  function drawRow(
    cells: string[],
    styles: CellStyle[],
    measured: { heights: number[]; height: number },
    options: { shaded?: boolean; totals?: boolean },
  ) {
    const { heights, height } = measured
    if (options.totals) {
      doc.rect(marginX, y, width, height).fill(palette.totalsBg)
      doc
        .save()
        .moveTo(marginX, y)
        .lineTo(marginX + width, y)
        .lineWidth(1)
        .strokeColor(palette.brand)
        .stroke()
        .restore()
    } else if (options.shaded) {
      doc.rect(marginX, y, width, height).fill(palette.zebra)
    }
    doc
      .save()
      .moveTo(marginX, y + height)
      .lineTo(marginX + width, y + height)
      .lineWidth(0.5)
      .strokeColor(options.totals ? palette.pillBorder : palette.rowDivider)
      .stroke()
      .restore()
    let x = marginX
    columns.forEach((column, index) => {
      if (cells[index])
        drawText(
          cells[index],
          x + cellPadX,
          y + (height - heights[index]) / 2,
          column.size,
          styles[index].color,
          { width: cellWidth(index), align: column.align },
          Boolean(styles[index].bold),
        )
      x += column.width
    })
    y += height
  }

  function drawPill(
    text: string,
    x: number,
    top: number,
    colors: { bg: string; border: string; ink: string },
  ) {
    const pillWidth = doc.fontSize(8).widthOfString(text) + 14
    doc
      .save()
      .roundedRect(x, top - 0.5, pillWidth, 15, 3.5)
      .fillAndStroke(colors.bg, colors.border)
      .restore()
    doc
      .fontSize(8)
      .fillColor(colors.ink)
      .text(text, x + 7, top + 2, { lineBreak: false })
    return x + pillWidth
  }

  function drawSummaryCards(top: number) {
    const rewards = totals.bonusMinor + totals.premiumMinor
    const cards = [
      {
        label: 'სულ ჯამი',
        value: `${formatMoney(totals.totalMinor)} ₾`,
        sub: totals.missingTotalCount
          ? `ჯამში არ შედის: ${totals.missingTotalCount} თანამშრომელი`
          : `თანამშრომლები: ${lines.length}`,
        accent: palette.brand,
        valueColor: palette.ink,
      },
      {
        label: 'ხელფასი',
        value: `${formatMoney(totals.salaryMinor)} ₾`,
        sub: `ნამუშევარი დრო: ${formatWorkedTime(totals.workedSeconds)}`,
        accent: palette.inkSecondary,
        valueColor: palette.ink,
      },
      {
        label: 'ბონუსები და პრემიები',
        value: `${formatMoney(rewards)} ₾`,
        sub: `${formatMoney(totals.bonusMinor)} + ${formatMoney(totals.premiumMinor)} ₾`,
        accent: rewards > 0 ? palette.green : palette.inkMuted,
        valueColor: rewards > 0 ? palette.green : palette.ink,
      },
      {
        label: 'ჯარიმები',
        value: `${formatMoney(totals.fineMinor)} ₾`,
        sub: 'ვალუტა: GEL (₾)',
        accent: totals.fineMinor > 0 ? palette.red : palette.inkMuted,
        valueColor: totals.fineMinor > 0 ? palette.red : palette.ink,
      },
    ]
    const cardWidth = (width - (cards.length - 1) * cardGap) / cards.length
    cards.forEach((card, index) => {
      const cardX = marginX + index * (cardWidth + cardGap)
      doc
        .save()
        .roundedRect(cardX, top, cardWidth, cardHeight, 5)
        .fillAndStroke(palette.surface, palette.border)
        .roundedRect(cardX, top + 7, 2.5, cardHeight - 14, 1.25)
        .fill(card.accent)
        .restore()
      const innerX = cardX + 11
      const innerWidth = cardWidth - 18
      doc
        .fontSize(7.5)
        .fillColor(palette.inkMuted)
        .text(card.label, innerX, top + 6, {
          width: innerWidth,
          lineBreak: false,
        })
      drawText(
        card.value,
        innerX,
        top + 17,
        11.5,
        card.valueColor,
        { width: innerWidth, lineBreak: false },
        true,
      )
      doc
        .fontSize(7)
        .fillColor(palette.inkMuted)
        .text(card.sub, innerX, top + 33, {
          width: innerWidth,
          lineBreak: false,
        })
    })
    return top + cardHeight + 14
  }

  function drawFirstPageHeader() {
    doc.rect(marginX, marginTop, width, 2.5).fill(palette.brand)
    const headerTop = marginTop + 10
    doc
      .fontSize(8.5)
      .fillColor(palette.inkMuted)
      .text(APP_NAME, marginX, headerTop, { lineBreak: false })
    drawText(
      title,
      marginX,
      headerTop + 13,
      18,
      palette.ink,
      { lineBreak: false },
      true,
    )

    const subY = headerTop + 40
    doc
      .fontSize(9.5)
      .fillColor(palette.inkSecondary)
      .text(month, marginX, subY, { lineBreak: false })
    const afterPeriod = drawPill(
      periodLabel,
      marginX + doc.fontSize(9.5).widthOfString(month) + 10,
      subY,
      { bg: palette.pillBg, border: palette.pillBorder, ink: palette.ink },
    )
    drawPill(
      preliminary ? 'წინასწარი' : 'საბოლოო',
      afterPeriod + 6,
      subY,
      preliminary
        ? {
            bg: palette.amberBg,
            border: palette.amberBorder,
            ink: palette.amber,
          }
        : { bg: '#dcfce7', border: '#86efac', ink: palette.green },
    )

    const metaWidth = 260
    const metaX = marginX + width - metaWidth
    doc
      .fontSize(8)
      .fillColor(palette.inkMuted)
      .text(`ექსპორტის თარიღი: ${report.exportedOn}`, metaX, headerTop + 2, {
        width: metaWidth,
        align: 'right',
        lineBreak: false,
      })
      .text('ვალუტა: GEL (₾)', metaX, headerTop + 16, {
        width: metaWidth,
        align: 'right',
        lineBreak: false,
      })
      .text(
        preliminary
          ? 'თანხები შეიძლება შეიცვალოს'
          : 'თვე დასრულებულია და გადამოწმებულია',
        metaX,
        headerTop + 30,
        { width: metaWidth, align: 'right', lineBreak: false },
      )

    const dividerY = subY + 22
    doc
      .save()
      .moveTo(marginX, dividerY)
      .lineTo(marginX + width, dividerY)
      .lineWidth(0.75)
      .strokeColor(palette.border)
      .stroke()
      .restore()
    y = drawSummaryCards(dividerY + 12)
    drawTableHeader()
  }

  function drawContinuationHeader() {
    doc.rect(marginX, marginTop, width, 2).fill(palette.brand)
    const textY = marginTop + 9
    drawText(
      `${APP_NAME}  |  ${title}`,
      marginX,
      textY,
      9.5,
      palette.ink,
      { lineBreak: false },
      true,
    )
    doc
      .fontSize(8.5)
      .fillColor(palette.inkMuted)
      .text(`${month}  |  ${periodLabel}`, marginX, textY + 1, {
        width,
        align: 'right',
        lineBreak: false,
      })
    y = textY + 20
    drawTableHeader()
  }

  function drawFooters() {
    const range = doc.bufferedPageRange()
    const lineY = doc.page.height - footerHeight + 2
    for (let index = 0; index < range.count; index++) {
      doc.switchToPage(range.start + index)
      doc
        .save()
        .moveTo(marginX, lineY)
        .lineTo(marginX + width, lineY)
        .lineWidth(0.5)
        .strokeColor(palette.border)
        .stroke()
        .restore()
      doc
        .fontSize(7.5)
        .fillColor(palette.inkMuted)
        .text(
          `${APP_NAME}  |  ${title}  |  ${month}  |  ${periodLabel}  |  ${report.exportedOn}`,
          marginX,
          lineY + 7,
          { lineBreak: false },
        )
        .text(`გვერდი ${index + 1} / ${range.count}`, marginX, lineY + 7, {
          width,
          align: 'right',
          lineBreak: false,
        })
    }
  }

  async function ensureRoom(height: number) {
    if (y + height <= bottomLimit) return true
    // Yield between pages so a large export leaves time for other requests.
    await setImmediate()
    if (doc.destroyed) return false
    doc.addPage()
    drawContinuationHeader()
    return true
  }

  async function render() {
    await setImmediate()
    if (doc.destroyed) return
    drawFirstPageHeader()

    if (!lines.length) {
      doc
        .fontSize(bodySize)
        .fillColor(palette.inkMuted)
        .text('შესაბამისი ჩანაწერი არ მოიძებნა', marginX, y + 11, {
          width,
          align: 'center',
        })
    }

    for (const [index, line] of lines.entries()) {
      const cells = [
        line.employeeName,
        line.salaryKind,
        formatWorkedTime(line.workedSeconds),
        line.salaryMinor === null ? '-' : formatMoney(line.salaryMinor),
        formatMoney(line.businessTripMinor),
        formatMoney(line.bonusMinor),
        formatMoney(line.premiumMinor),
        formatMoney(line.fineMinor),
        line.totalMinor === null ? '-' : formatMoney(line.totalMinor),
        line.status,
      ]
      const styles: CellStyle[] = [
        { color: palette.ink },
        { color: palette.inkSecondary },
        { color: line.workedSeconds ? palette.ink : palette.inkMuted },
        line.salaryMinor === null
          ? { color: palette.inkFaint }
          : amountStyle(line.salaryMinor),
        amountStyle(line.businessTripMinor),
        amountStyle(line.bonusMinor),
        amountStyle(line.premiumMinor),
        amountStyle(line.fineMinor, 'fine'),
        line.totalMinor === null
          ? { color: palette.inkFaint }
          : {
              color: line.totalMinor < 0 ? palette.red : palette.ink,
              bold: true,
            },
        { color: palette.inkMuted },
      ]
      const measured = measureRow(cells)
      if (!(await ensureRoom(measured.height))) return
      drawRow(cells, styles, measured, { shaded: index % 2 === 1 })
    }

    if (lines.length) {
      const cells = [
        `სულ (${lines.length})`,
        '',
        formatWorkedTime(totals.workedSeconds),
        formatMoney(totals.salaryMinor),
        formatMoney(totals.businessTripMinor),
        formatMoney(totals.bonusMinor),
        formatMoney(totals.premiumMinor),
        formatMoney(totals.fineMinor),
        formatMoney(totals.totalMinor),
        totals.missingTotalCount
          ? `ჯამში არ შედის: ${totals.missingTotalCount}`
          : '',
      ]
      const bold = { color: palette.ink, bold: true }
      const styles: CellStyle[] = [
        bold,
        bold,
        bold,
        bold,
        bold,
        bold,
        bold,
        totals.fineMinor > 0 ? { color: palette.red, bold: true } : bold,
        bold,
        { color: palette.inkMuted },
      ]
      const measured = measureRow(cells)
      if (!(await ensureRoom(measured.height))) return
      drawRow(cells, styles, measured, { totals: true })
    }

    drawFooters()
    doc.flushPages()
    doc.end()
  }

  const stream = Readable.toWeb(doc)
  void render().catch((error: unknown) => {
    doc.destroy(
      error instanceof Error ? error : new Error('PDF rendering failed'),
    )
  })
  return stream
}
