import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GpsVisitCrewSheet } from './gps-visit-crew-sheet'

const api = vi.hoisted(() => ({
  read: vi.fn(),
  save: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('../gps-visit-crew.functions', () => ({
  getGpsVisitCrew: api.read,
  saveGpsVisitCrewCorrection: api.save,
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('sonner', () => ({ toast: { success: api.success, error: api.error } }))

const visitId = '019a4fb0-1234-7000-8000-000000000001'
const luka = '019a4fb0-1234-7000-8000-00000000000b'
const giga = '019a4fb0-1234-7000-8000-00000000000d'

beforeEach(() => {
  vi.clearAllMocks()
  api.read.mockResolvedValue({
    ok: true,
    value: {
      visit: {
        id: visitId,
        jobTitle: 'ბანერის მონტაჟი',
        workDate: '2026-11-17',
        timezone: 'Asia/Tbilisi',
        confirmedEntryAt: '2026-11-17T07:00:00.000Z',
        confirmedExitAt: '2026-11-17T09:00:00.000Z',
        onSiteSeconds: 7200,
        status: 'completed',
      },
      crew: [
        { employeeId: luka, name: 'ლუკა მონტაჟნიკი', outcome: 'recorded' },
        {
          employeeId: '019a4fb0-1234-7000-8000-00000000000c',
          name: 'ნინო ფიქსირებული',
          outcome: 'removed',
        },
      ],
      history: [],
      candidates: [{ employeeId: giga, name: 'გიგა მონტაჟნიკი' }],
    },
  })
  api.save.mockResolvedValue({ ok: true, value: { visitId } })
})

function renderSheet(onSaved = vi.fn()) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <GpsVisitCrewSheet actorId="hr" visitId={visitId} onSaved={onSaved} />
    </QueryClientProvider>,
  )
  return onSaved
}

describe('GPS visit crew sheet', () => {
  it('replaces a crew member with a required reason', async () => {
    const user = userEvent.setup()
    const onSaved = renderSheet()
    await user.click(screen.getByRole('button', { name: 'შემსრულებლები' }))
    expect(await screen.findByText('ბანერის მონტაჟი')).toBeVisible()
    expect(screen.getByText('ნინო ფიქსირებული · ამოღებულია')).toBeVisible()

    // Nothing chosen: explained in Georgian and nothing is sent. The reason is optional.
    await user.click(
      screen.getByRole('button', { name: 'შემსრულებლების შენახვა' }),
    )
    expect(
      await screen.findByText(
        'აირჩიეთ ამოსაღები ან დასამატებელი თანამშრომელი.',
      ),
    ).toBeVisible()
    expect(screen.getByText('(არასავალდებულო)')).toBeVisible()
    expect(api.save).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('combobox', { name: 'ამოსაღები თანამშრომელი' }),
    )
    await user.click(
      await screen.findByRole('option', { name: 'ლუკა მონტაჟნიკი' }),
    )
    await user.click(
      screen.getByRole('combobox', { name: 'დასამატებელი თანამშრომელი' }),
    )
    await user.click(
      await screen.findByRole('option', { name: 'გიგა მონტაჟნიკი' }),
    )
    await user.type(
      screen.getByRole('textbox', { name: /მიზეზი/ }),
      'ლუკას ნაცვლად გიგა წავიდა',
    )
    await user.click(
      screen.getByRole('button', { name: 'შემსრულებლების შენახვა' }),
    )
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith({
        data: {
          visitId,
          removeEmployeeId: luka,
          addEmployeeId: giga,
          reason: 'ლუკას ნაცვლად გიგა წავიდა',
        },
      }),
    )
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(api.success).toHaveBeenCalledWith('შემსრულებლები შესწორდა.')
  })

  it('saves without a reason and shows the server refusal, keeping the sheet open', async () => {
    const user = userEvent.setup()
    api.save.mockResolvedValue({
      ok: false,
      message:
        'ამ თვის ხელფასი უკვე გაცემულია, ამიტომ შემსრულებლები აღარ იცვლება.',
    })
    const onSaved = renderSheet()
    await user.click(screen.getByRole('button', { name: 'შემსრულებლები' }))
    await user.click(
      await screen.findByRole('combobox', { name: 'ამოსაღები თანამშრომელი' }),
    )
    await user.click(
      await screen.findByRole('option', { name: 'ლუკა მონტაჟნიკი' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'შემსრულებლების შენახვა' }),
    )
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith({
        data: {
          visitId,
          removeEmployeeId: luka,
          addEmployeeId: null,
          reason: '',
        },
      }),
    )
    await waitFor(() =>
      expect(api.error).toHaveBeenCalledWith(
        'ამ თვის ხელფასი უკვე გაცემულია, ამიტომ შემსრულებლები აღარ იცვლება.',
      ),
    )
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeVisible()
  })
})
