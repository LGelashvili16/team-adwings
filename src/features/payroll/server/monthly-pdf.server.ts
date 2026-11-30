import '@tanstack/react-start/server-only'
import { Readable } from 'node:stream'
import { setImmediate } from 'node:timers/promises'
import PDFDocument from 'pdfkit'
import { APP_NAME } from '#/lib/app'
import { formatGeorgianMonth } from '#/lib/date-format'
import {
  formatPlannedPayoutDate,
  monthlyPayrollColumns,
  monthlyPayrollExportStages,
  monthlyPayrollPeriodLabels,
  monthlyPayrollRemainingMinor,
  monthlyPayrollStageDateLabel,
} from '../monthly.rules'
import fontData from './fonts/NotoSansGeorgian.ttf?inline'
import type { MonthlyDirectory } from '../monthly.types'
import type { PayStage } from '../payroll-settings.schemas'

const font = Buffer.from(fontData.slice(fontData.indexOf(',') + 1), 'base64')

const marginX = 36
const marginTop = 28
const footerHeight = 32
const cardHeight = 46
const cardGap = 10

const palette = {
  ink: '#18181b',
  inkSecondary: '#3f3f46',
  inkMuted: '#71717a',
  inkFaint: '#a1a1aa',
  brand: '#27272a',
  headerBg: '#27272a',
  headerText: '#ffffff',
  surface: '#f7f7f7',
  zebra: '#fafafa',
  totalsBg: '#f0f0f2',
  pillBg: '#f0f0f2',
  pillBorder: '#d4d4d8',
  border: '#e4e4e7',
  rowDivider: '#ececef',
  green: '#166534',
  red: '#991b1b',
} as const

type PdfColumn = {
  label: string
  width: number
  align: 'left' | 'right' | 'center'
  size: number
  kind: 'name' | 'amount' | 'fine' | 'total' | 'paid' | 'date'
}

type CellStyle = {
  color: string
  bold?: boolean
}

function formatMoney(minor: number) {
  const sign = minor < 0 ? '-' : ''
  const abs = Math.abs(minor)
  const whole = String(Math.floor(abs / 100)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ' ',
  )
  const fractional = String(abs % 100).padStart(2, '0')
  return `${sign}${whole},${fractional}`
}

function formatAmountCell(minor: number | null) {
  return minor === null ? '-' : formatMoney(minor)
}

function defaultExportDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function stageDateHeader(stage: PayStage, split: boolean, stageCount: number) {
  const label = monthlyPayrollStageDateLabel(stage, split, stageCount)
  return stageCount > 1 ? label.replace(' ', '\n') : label
}

function amountHeaderLabel(label: string, compact: boolean) {
  const spaced = label.replace('(', ' (')
  return compact ? spaced.replace(' (', '\n(') : spaced
}

export function streamMonthlyPayrollPdf(
  report: MonthlyDirectory,
  options?: { exportedOn?: string },
) {
  const title = 'თვის ხელფასები'
  const month = formatGeorgianMonth(report.month)
  const periodLabel = monthlyPayrollPeriodLabels[report.period]
  const exportedOn = options?.exportedOn ?? defaultExportDate()

  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: marginTop, bottom: 0, left: marginX, right: marginX },
    bufferPages: true,
    lang: 'ka',
    info: { Title: `${title} - ${report.month}`, Author: APP_NAME },
  }).font(font)

  const width = doc.page.width - 2 * marginX
  const bottomLimit = doc.page.height - footerHeight - 8
  const amountColumns = monthlyPayrollColumns(report.period)
  const stages = monthlyPayrollExportStages(report)
  const split = report.paymentWindows.some((window) => window.stage === 'first')

  const compact = stages.length >= 2
  const dense = stages.length === 3
  const cellPadX = dense ? 4 : compact ? 6 : 8
  const cellPadY = dense ? 5 : 6
  const bodySize = dense ? 8 : compact ? 8.5 : 9
  const headerSize = dense ? 7.5 : compact ? 8 : 8.5
  const dateSize = dense ? 7.2 : compact ? 8 : 8.5

  const dateWidth = dense ? 97 : compact ? 104 : 138
  const amountCount = amountColumns.length + 1
  const amountWidth = dense
    ? 56
    : compact
      ? 66
      : (width - (report.period === 'first' ? 248 : 210) - dateWidth) /
        amountCount
  const nameWidth =
    width - stages.length * dateWidth - amountCount * amountWidth

  const columns: PdfColumn[] = [
    {
      label: 'თანამშრომელი',
      width: nameWidth,
      align: 'left',
      size: bodySize,
      kind: 'name',
    },
    ...amountColumns.map(([key, label]): PdfColumn => ({
      label: amountHeaderLabel(label, compact),
      width: amountWidth,
      align: 'right',
      size: bodySize,
      kind:
        key === 'fineMinor'
          ? 'fine'
          : key === 'totalMinor'
            ? 'total'
            : 'amount',
    })),
    {
      label: dense ? 'გაცემული' : 'გაცემული თანხა',
      width: amountWidth,
      align: 'right',
      size: bodySize,
      kind: 'paid',
    },
    ...stages.map(([stage]): PdfColumn => ({
      label: stageDateHeader(stage, split, stages.length),
      width: dateWidth,
      align: 'center',
      size: dateSize,
      kind: 'date',
    })),
  ]

  // Compute summary metrics and column totals once.
  let totalPayableMinor = 0
  let totalPaidMinor = 0
  let totalRemainingMinor = 0
  let totalFineMinor = 0
  let readyCount = 0
  let paidCount = 0
  const amountKeys = [
    ...amountColumns.map(([key]) => key),
    'paidMinor',
  ] as const
  const columnSums = amountKeys.map(() => ({ sum: 0, count: 0 }))

  for (const row of report.records) {
    if (row.totalMinor !== null) {
      totalPayableMinor += row.totalMinor
      readyCount++
      totalRemainingMinor += monthlyPayrollRemainingMinor(row) ?? 0
    }
    if (row.paidMinor !== null) {
      totalPaidMinor += row.paidMinor
      if (row.paidMinor > 0) paidCount++
    }
    if (row.fineMinor !== null && row.fineMinor > 0) {
      totalFineMinor += row.fineMinor
    }
    amountKeys.forEach((key, idx) => {
      const value = row[key]
      if (value !== null) {
        columnSums[idx].sum += value
        columnSums[idx].count++
      }
    })
  }

  const cellWidth = (index: number) => columns[index].width - 2 * cellPadX
  const isCancelled = () => doc.destroyed

  function drawStyledText(
    text: string,
    x: number,
    yPos: number,
    size: number,
    color: string,
    textOptions: PDFKit.Mixins.TextOptions,
    bold = false,
  ) {
    doc.fontSize(size).fillColor(color)
    if (bold) {
      doc
        .strokeColor(color)
        .lineWidth(Math.max(0.18, size * 0.024))
        .text(text, x, yPos, { ...textOptions, fill: true, stroke: true })
    } else {
      doc.text(text, x, yPos, textOptions)
    }
  }

  function measureRow(cells: string[], header = false) {
    const heights = cells.map((cell, index) =>
      doc
        .fontSize(header ? headerSize : columns[index].size)
        .heightOfString(cell, { width: cellWidth(index) }),
    )
    const minHeight = header ? 26 : dense ? 22 : 24
    return {
      heights,
      height: Math.max(minHeight, Math.max(...heights) + 2 * cellPadY),
    }
  }

  let y = marginTop

  function drawTableHeader() {
    const labels = columns.map(({ label }) => label)
    const { heights, height } = measureRow(labels, true)
    doc
      .save()
      .roundedRect(marginX, y, width, height, 4)
      .fill(palette.headerBg)
      .restore()
    // Square off bottom corners of the header bar so data rows join cleanly.
    doc
      .save()
      .rect(marginX, y + height - 4, width, 4)
      .fill(palette.headerBg)
      .restore()

    let x = marginX
    for (const [index, column] of columns.entries()) {
      const textY = y + (height - heights[index]) / 2
      drawStyledText(
        labels[index],
        x + cellPadX,
        textY,
        headerSize,
        palette.headerText,
        { width: cellWidth(index), align: column.align },
        true,
      )
      x += column.width
    }
    y += height
  }

  function drawDataRow(
    cells: string[],
    styles: CellStyle[],
    height: number,
    heights: number[],
    rowOptions: { shaded?: boolean; totals?: boolean },
  ) {
    if (rowOptions.totals) {
      doc.rect(marginX, y, width, height).fill(palette.totalsBg)
      doc
        .save()
        .moveTo(marginX, y)
        .lineTo(marginX + width, y)
        .lineWidth(1)
        .strokeColor(palette.brand)
        .stroke()
        .moveTo(marginX, y + height)
        .lineTo(marginX + width, y + height)
        .lineWidth(0.75)
        .strokeColor(palette.pillBorder)
        .stroke()
        .restore()
    } else {
      if (rowOptions.shaded) {
        doc.rect(marginX, y, width, height).fill(palette.zebra)
      }
      doc
        .save()
        .moveTo(marginX, y + height)
        .lineTo(marginX + width, y + height)
        .lineWidth(0.5)
        .strokeColor(palette.rowDivider)
        .stroke()
        .restore()
    }

    let x = marginX
    for (const [index, column] of columns.entries()) {
      const cell = cells[index]
      if (cell) {
        const textY = y + (height - heights[index]) / 2
        drawStyledText(
          cell,
          x + cellPadX,
          textY,
          column.size,
          styles[index].color,
          { width: cellWidth(index), align: column.align },
          Boolean(styles[index].bold),
        )
      }
      x += column.width
    }
    y += height
  }

  function drawSummaryCards(topY: number) {
    const cards = [
      {
        label: 'სულ გასაცემი',
        value: formatMoney(totalPayableMinor),
        suffix: ' ₾',
        sub: `მომზადებული: ${readyCount} / ${report.records.length}`,
        accent: palette.brand,
        valueColor: palette.ink,
        subColor: palette.inkMuted,
      },
      {
        label: 'გაცემულია',
        value: formatMoney(totalPaidMinor),
        suffix: ' ₾',
        sub: `გაცემული ჩანაწერი: ${paidCount}`,
        accent: totalPaidMinor > 0 ? palette.green : palette.inkMuted,
        valueColor: totalPaidMinor > 0 ? palette.green : palette.ink,
        subColor: palette.inkMuted,
      },
      {
        label: 'დარჩენილი',
        value: formatMoney(totalRemainingMinor),
        suffix: ' ₾',
        sub: 'გასაცემი ნაშთი',
        accent: palette.inkSecondary,
        valueColor: palette.ink,
        subColor: palette.inkMuted,
      },
      {
        label: 'თანამშრომლები',
        value: String(report.records.length),
        suffix: '',
        sub:
          totalFineMinor > 0 && report.period !== 'first'
            ? `ჯარიმები: ${formatMoney(totalFineMinor)} ₾`
            : 'ვალუტა: GEL (₾)',
        accent:
          totalFineMinor > 0 && report.period !== 'first'
            ? palette.red
            : palette.inkMuted,
        valueColor: palette.ink,
        subColor:
          totalFineMinor > 0 && report.period !== 'first'
            ? palette.red
            : palette.inkMuted,
      },
    ]

    const cardWidth = (width - (cards.length - 1) * cardGap) / cards.length
    cards.forEach((card, index) => {
      const cardX = marginX + index * (cardWidth + cardGap)
      doc
        .save()
        .roundedRect(cardX, topY, cardWidth, cardHeight, 5)
        .fillAndStroke(palette.surface, palette.border)
        .restore()
      doc
        .save()
        .roundedRect(cardX, topY + 7, 2.5, cardHeight - 14, 1.25)
        .fill(card.accent)
        .restore()

      const innerX = cardX + 11
      const innerWidth = cardWidth - 18
      doc
        .fontSize(7.5)
        .fillColor(palette.inkMuted)
        .text(card.label, innerX, topY + 6, {
          width: innerWidth,
          lineBreak: false,
        })
      const valueWidth = doc.fontSize(11.5).widthOfString(card.value)
      drawStyledText(
        card.value,
        innerX,
        topY + 17,
        11.5,
        card.valueColor,
        { lineBreak: false },
        true,
      )
      if (card.suffix) {
        doc
          .fontSize(10.5)
          .fillColor(card.valueColor)
          .text(card.suffix, innerX + valueWidth + 1, topY + 18, {
            lineBreak: false,
          })
      }
      doc
        .fontSize(7)
        .fillColor(card.subColor)
        .text(card.sub, innerX, topY + 33, {
          width: innerWidth,
          lineBreak: false,
        })
    })

    return topY + cardHeight + 14
  }

  function drawFirstPageHeader() {
    // Top subtle brand accent bar.
    doc.rect(marginX, marginTop, width, 2.5).fill(palette.brand)

    const headerTop = marginTop + 10
    doc
      .fontSize(8.5)
      .fillColor(palette.inkMuted)
      .text(APP_NAME, marginX, headerTop, { lineBreak: false })

    drawStyledText(
      title,
      marginX,
      headerTop + 13,
      18,
      palette.ink,
      { lineBreak: false },
      true,
    )

    // Month + period pill badge below the title.
    const subY = headerTop + 40
    doc
      .fontSize(9.5)
      .fillColor(palette.inkSecondary)
      .text(month, marginX, subY, { lineBreak: false })

    const monthWidth = doc.fontSize(9.5).widthOfString(month)
    const pillX = marginX + monthWidth + 10
    const pillTextWidth = doc.fontSize(8).widthOfString(periodLabel)
    const pillW = pillTextWidth + 14
    const pillH = 15
    doc
      .save()
      .roundedRect(pillX, subY - 0.5, pillW, pillH, 3.5)
      .fillAndStroke(palette.pillBg, palette.pillBorder)
      .restore()
    doc
      .fontSize(8)
      .fillColor(palette.ink)
      .text(periodLabel, pillX + 7, subY + 2, { lineBreak: false })

    // Right-aligned document metadata block.
    const metaWidth = 220
    const metaX = marginX + width - metaWidth
    doc
      .fontSize(8)
      .fillColor(palette.inkMuted)
      .text(`ექსპორტის თარიღი: ${exportedOn}`, metaX, headerTop + 2, {
        width: metaWidth,
        align: 'right',
        lineBreak: false,
      })
      .text('ვალუტა: GEL (₾)', metaX, headerTop + 16, {
        width: metaWidth,
        align: 'right',
        lineBreak: false,
      })
      .text('თარიღები: დაგეგმილი პერიოდი', metaX, headerTop + 30, {
        width: metaWidth,
        align: 'right',
        lineBreak: false,
      })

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
    drawStyledText(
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
    const totalPages = range.count
    const lineY = doc.page.height - footerHeight + 2
    const textY = lineY + 7

    for (let i = 0; i < totalPages; i++) {
      doc.switchToPage(range.start + i)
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
          `${APP_NAME}  |  ${title}  |  ${month}  |  ${exportedOn}`,
          marginX,
          textY,
          { lineBreak: false },
        )
        .text(`გვერდი ${i + 1} / ${totalPages}`, marginX, textY, {
          width,
          align: 'right',
          lineBreak: false,
        })
    }
  }

  async function render() {
    await setImmediate()
    if (isCancelled()) return
    drawFirstPageHeader()

    if (!report.records.length) {
      doc
        .save()
        .rect(marginX, y, width, 34)
        .fill(palette.zebra)
        .moveTo(marginX, y + 34)
        .lineTo(marginX + width, y + 34)
        .lineWidth(0.5)
        .strokeColor(palette.border)
        .stroke()
        .restore()
      doc
        .fontSize(bodySize)
        .fillColor(palette.inkMuted)
        .text('შესაბამისი ჩანაწერი არ მოიძებნა', marginX, y + 11, {
          width,
          align: 'center',
        })
    } else {
      for (const [index, row] of report.records.entries()) {
        const cells = [
          row.employeeName.replace(/\s+/gu, ' '),
          ...amountColumns.map(([key]) => formatAmountCell(row[key])),
          formatAmountCell(row.paidMinor),
          ...stages.map(
            ([stage]) => formatPlannedPayoutDate(row.payoutDates[stage]) || '-',
          ),
        ]
        const styles: CellStyle[] = [
          { color: palette.ink },
          ...amountColumns.map(([key]): CellStyle => {
            const value = row[key]
            if (value === null) return { color: palette.inkFaint }
            if (key === 'fineMinor' && value > 0) {
              return { color: palette.red, bold: true }
            }
            if (key === 'totalMinor') {
              return {
                color: value === 0 ? palette.inkMuted : palette.ink,
                bold: value > 0,
              }
            }
            return { color: value === 0 ? palette.inkMuted : palette.ink }
          }),
          {
            color:
              row.paidMinor === null
                ? palette.inkFaint
                : row.paidMinor > 0
                  ? palette.green
                  : palette.inkMuted,
            bold: (row.paidMinor ?? 0) > 0,
          },
          ...stages.map(([stage]): CellStyle => {
            const planned = formatPlannedPayoutDate(row.payoutDates[stage])
            return { color: planned ? palette.inkSecondary : palette.inkFaint }
          }),
        ]

        const { heights, height } = measureRow(cells)
        if (y + height > bottomLimit) {
          // Yield between pages so large exports leave time for other requests.
          await setImmediate()
          if (isCancelled()) return
          doc.addPage()
          drawContinuationHeader()
        }
        drawDataRow(cells, styles, height, heights, {
          shaded: index % 2 === 1,
        })
      }

      // Render Totals row at the end of the table.
      const totalCells = [
        `სულ (${report.records.length})`,
        ...columnSums.map(({ sum, count }) =>
          count === 0 ? '-' : formatMoney(sum),
        ),
        ...stages.map(() => ''),
      ]
      const totalStyles: CellStyle[] = [
        { color: palette.ink, bold: true },
        ...amountColumns.map(([key], idx): CellStyle => {
          const { sum, count } = columnSums[idx]
          if (count === 0) return { color: palette.inkFaint, bold: true }
          if (key === 'fineMinor' && sum > 0) {
            return { color: palette.red, bold: true }
          }
          return {
            color: sum === 0 ? palette.inkMuted : palette.ink,
            bold: true,
          }
        }),
        {
          color:
            columnSums[columnSums.length - 1].count === 0
              ? palette.inkFaint
              : columnSums[columnSums.length - 1].sum > 0
                ? palette.green
                : palette.inkMuted,
          bold: true,
        },
        ...stages.map((): CellStyle => ({ color: palette.inkMuted })),
      ]
      const totalMeasured = measureRow(totalCells)
      const totalHeight = Math.max(26, totalMeasured.height)
      if (y + totalHeight > bottomLimit) {
        await setImmediate()
        if (isCancelled()) return
        doc.addPage()
        drawContinuationHeader()
      }
      drawDataRow(totalCells, totalStyles, totalHeight, totalMeasured.heights, {
        totals: true,
      })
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
