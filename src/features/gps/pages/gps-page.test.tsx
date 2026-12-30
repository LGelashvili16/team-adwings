import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { GpsPage } from './gps-page'
import { GpsHistoryPage } from './gps-history-page'
import { GpsMapToggleLayer } from '../components/gps-map-toggle-layer'
import { GpsMapView } from '../components/gps-map-view'
import { gpsSearchSchema } from '../gps.schemas'
import type { ComponentProps, ReactNode } from 'react'

const { deleteDevice, getHistory, getMapDevices, saveDevice } = vi.hoisted(
  () => ({
    deleteDevice: vi.fn(),
    getHistory: vi.fn(),
    getMapDevices: vi.fn(),
    saveDevice: vi.fn(),
  }),
)
vi.mock('../gps.functions', () => ({
  getGpsDiagnostics: async () => [
    { kind: 'heartbeat', receivedAt: tracker.lastContactAt },
    {
      kind: 'decode_error',
      receivedAt: tracker.lastContactAt,
      errorCode: 'invalid_checksum',
    },
  ],
  getGpsHistory: getHistory,
  getGpsMapDevices: getMapDevices,
  updateGpsDevice: saveDevice,
  deleteGpsDevice: deleteDevice,
}))
const { readGeofenceSettings, saveGeofenceSettings } = vi.hoisted(() => ({
  readGeofenceSettings: vi.fn(async () => ({
    ok: true,
    value: { diameter: 200, version: 0 },
  })),
  saveGeofenceSettings: vi.fn(),
}))
vi.mock('#/features/jobs/jobs.functions', () => ({
  readJobGeofenceSettings: readGeofenceSettings,
  updateJobGeofenceSettings: saveGeofenceSettings,
}))
vi.mock('../components/gps-history-map', () => ({
  GpsHistoryMap: ({
    stops,
    frame,
    onSelectStop,
  }: {
    stops: Array<{ number: number }>
    frame: { latitude: number; longitude: number } | null
    onSelectStop: (stop: { number: number }) => void
  }) => (
    <div
      aria-label="მარშრუტის რუკა"
      data-frame={frame ? `${frame.latitude},${frame.longitude}` : ''}
    >
      {stops.map((stop) => (
        <button
          key={stop.number}
          type="button"
          onClick={() => onSelectStop(stop)}
        >
          {`რუკის გაჩერება ${stop.number}`}
        </button>
      ))}
    </div>
  ),
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
// One object, like the router's own state: a new one per read would never settle.
const routerState = vi.hoisted(() => ({
  search: {},
  state: { __TSR_index: 0 },
}))
vi.mock('@tanstack/react-router', () => ({
  ClientOnly: ({ children }: { children: ReactNode }) => children,
  useRouter: () => ({ history: { go: vi.fn() } }),
  useRouterState: () => routerState,
  useElementScrollRestoration: () => undefined,
  Link: ({
    to,
    search,
    params,
    state,
    ...props
  }: ComponentProps<'a'> & {
    to: string
    state?: { listOrigin?: unknown }
    search?: { page?: number }
    params?: { deviceId: string }
  }) => (
    <a
      {...props}
      data-keeps-list={Boolean(state?.listOrigin)}
      href={`${params ? to.replace('$deviceId', params.deviceId) : to}${search?.page ? `?page=${search.page}` : ''}`}
    />
  ),
}))
vi.mock('#/components/ui/map', () => ({
  Map: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  MapMarker: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  MapControls: () => null,
  useMap: () => ({
    map: { easeTo: vi.fn(), fitBounds: vi.fn(), getZoom: () => 10 },
    library: {
      LngLatBounds: class {
        extend() {}
      },
    },
    loaded: false,
  }),
}))

const tracker = {
  id: '019abb95-5882-78b2-94c1-83d1093b44ca',
  name: 'სატესტო ტრეკერი',
  reportedId: '009590038494',
  phone: null as string | null,
  enabled: true,
  version: 1,
  lastContactAt: new Date('2026-11-21T09:02:00Z'),
  position: {
    latitude: 41.71853,
    longitude: 44.74087,
    fixAt: new Date('2026-11-21T09:00:00Z'),
    speedKmh: 0,
  },
}
function showPage(canManage: boolean, q = '') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <GpsPage
        actorId="gps-test"
        canManage={canManage}
        search={gpsSearchSchema.parse({ q })}
        onSearch={vi.fn()}
      />
    </QueryClientProvider>,
  )
}

/** Opens the tracker card's three-dot menu and picks one action. */
async function chooseDeviceAction(
  user: ReturnType<typeof userEvent.setup>,
  action: string,
) {
  await user.click(
    await screen.findByRole('button', { name: `${tracker.name}: მოქმედებები` }),
  )
  await user.click(await screen.findByRole('menuitem', { name: action }))
}

it('lets GPS managers edit and explicitly save the diameter in the map legend', async () => {
  getMapDevices.mockResolvedValue({ devices: [], total: 0 })
  readGeofenceSettings.mockResolvedValueOnce({
    ok: true,
    value: { diameter: 200, version: 0 },
  })
  saveGeofenceSettings.mockImplementationOnce(async () => {
    const setting = { ok: true, value: { diameter: 100, version: 1 } }
    readGeofenceSettings.mockResolvedValueOnce(setting)
    return setting
  })
  showPage(true)
  const legend = await screen.findByRole('group', {
    name: 'რუკის ნიშნების განმარტება',
  })
  const input = await within(legend).findByRole('textbox', {
    name: 'სამუშაოების გეოზონის დიამეტრი (მ)',
  })
  const save = within(legend).getByRole('button', { name: 'შენახვა' })
  expect(input).toHaveValue('200')
  expect(save).toBeDisabled()
  expect(within(legend).queryByRole('combobox')).not.toBeInTheDocument()
  const user = userEvent.setup()
  await user.clear(input)
  await user.type(input, '100')
  expect(saveGeofenceSettings).not.toHaveBeenCalled()
  await user.click(save)
  expect(saveGeofenceSettings).toHaveBeenCalledExactlyOnceWith({
    data: { diameter: 100 },
  })
  expect(
    await within(legend).findByRole('textbox', {
      name: 'სამუშაოების გეოზონის დიამეტრი (მ)',
    }),
  ).toHaveValue('100')
})

it('shows the diameter without edit controls for GPS viewers', async () => {
  getMapDevices.mockResolvedValue({ devices: [], total: 0 })
  showPage(false)
  const legend = await screen.findByRole('group', {
    name: 'რუკის ნიშნების განმარტება',
  })
  expect(await within(legend).findByText('200 მ')).toBeVisible()
  expect(within(legend).queryByRole('textbox')).not.toBeInTheDocument()
  expect(within(legend).queryByRole('button')).not.toBeInTheDocument()
})

it('validates and saves the diameter in whole meters', async () => {
  getMapDevices.mockResolvedValue({ devices: [], total: 0 })
  saveGeofenceSettings.mockClear()
  saveGeofenceSettings.mockImplementationOnce(async () => {
    const result = { ok: true, value: { diameter: 350, version: 1 } }
    readGeofenceSettings.mockResolvedValueOnce(result)
    return result
  })
  showPage(true)
  const user = userEvent.setup()
  const input = await screen.findByRole('textbox', {
    name: 'სამუშაოების გეოზონის დიამეტრი (მ)',
  })
  await user.clear(input)
  await user.type(input, '0')
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  expect(await screen.findByText(/შეიყვანეთ მთელი რიცხვი/)).toBeVisible()
  expect(saveGeofenceSettings).not.toHaveBeenCalled()
  await user.clear(input)
  await user.type(input, '350')
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  expect(saveGeofenceSettings).toHaveBeenCalledExactlyOnceWith({
    data: { diameter: 350 },
  })
  expect(
    await screen.findByRole('textbox', {
      name: 'სამუშაოების გეოზონის დიამეტრი (მ)',
    }),
  ).toHaveValue('350')
})

it.each([
  ['', 'GPS მოწყობილობები ჯერ არ არის დამატებული.'],
  ['ტრეკერი', 'ძიების შედეგები ვერ მოიძებნა.'],
])(
  'shows a placeholder when the successful GPS query has no results (%s)',
  async (q, heading) => {
    getMapDevices.mockResolvedValue({ devices: [], total: 0 })
    showPage(false, q)
    expect(await screen.findByRole('heading', { name: heading })).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  },
)

it('shows the load error when the query fails', async () => {
  getMapDevices.mockRejectedValue(new Error('Database unavailable'))
  showPage(false)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'მოწყობილობები ვერ ჩაიტვირთა.',
  )
})

it('selects a tracker from its card and opens its popup on the map', async () => {
  getMapDevices.mockResolvedValue({
    devices: [
      { ...tracker, batteryPercent: 63 },
      { ...tracker, id: 'no-fix', name: 'უპოზიციო', position: null },
    ],
    total: 2,
  })
  const user = userEvent.setup()
  showPage(false)
  const map = await screen.findByRole('region', {
    name: 'GPS მოწყობილობების მდებარეობები',
  })
  expect(
    within(map).getByRole('button', { name: /სატესტო ტრეკერი, ბოლო/ }),
  ).toHaveAttribute('aria-expanded', 'false')
  const list = within(screen.getByRole('list'))
  expect(list.getByRole('button', { name: /უპოზიციო/ })).toBeDisabled()
  expect(
    screen.queryByRole('button', { name: 'მოწყობილობის დამატება' }),
  ).toBeNull()
  expect(screen.queryByRole('button', { name: /მოქმედებები/ })).toBeNull()
  await user.click(list.getByRole('button', { name: /სატესტო ტრეკერი/ }))
  const popup = within(map).getByRole('group', {
    name: 'სატესტო ტრეკერი: დეტალები',
  })
  expect(within(popup).getByText('63%')).toBeVisible()
  expect(
    within(popup).getByRole('link', { name: 'მოწყობილობის ისტორია' }),
  ).toHaveAttribute('href', `/manage/gps/${tracker.id}`)
  // Both ways to the history remember this list for its back link.
  expect(
    within(popup).getByRole('link', { name: 'მოწყობილობის ისტორია' }),
  ).toHaveAttribute('data-keeps-list', 'true')
  expect(
    list.getByRole('link', { name: 'სატესტო ტრეკერი: ისტორია' }),
  ).toHaveAttribute('data-keeps-list', 'true')
  await user.click(within(popup).getByRole('button', { name: 'დახურვა' }))
  expect(within(map).queryByRole('group')).toBeNull()
  const pin = within(map).getByRole('button', { name: /სატესტო ტრეკერი, ბოლო/ })
  expect(pin).toHaveFocus()
  await user.keyboard('{Enter}')
  await user.tab()
  expect(within(map).getByRole('button', { name: 'დახურვა' })).toHaveFocus()
  await user.tab()
  expect(
    within(map).getByRole('link', { name: 'მოწყობილობის ისტორია' }),
  ).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(pin).toHaveFocus()
  expect(within(map).queryByRole('group')).toBeNull()
})

it('keeps the map mounted while searching, including when the search returns no matches', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  getMapDevices.mockResolvedValueOnce({ devices: [tracker], total: 1 })
  let finishSearch: (result: { devices: []; total: number }) => void = () => {}
  getMapDevices.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishSearch = resolve
      }),
  )
  const workspace = (q: string) => (
    <QueryClientProvider client={client}>
      <GpsMapView actorId="gps-test" canManage={false} q={q} />
    </QueryClientProvider>
  )
  const view = render(workspace(''))
  const pin = await screen.findByRole('button', {
    name: /სატესტო ტრეკერი, ბოლო/,
  })
  const map = screen.getByRole('region', {
    name: 'GPS მოწყობილობების მდებარეობები',
  })
  view.rerender(workspace('სხვა'))
  expect(pin).toBeVisible()
  expect(screen.getByRole('complementary')).toHaveAttribute('aria-busy', 'true')
  await act(() => {
    finishSearch({ devices: [], total: 0 })
  })
  expect(await screen.findByText('ძიების შედეგები ვერ მოიძებნა.')).toBeVisible()
  expect(
    screen.getByRole('region', { name: 'GPS მოწყობილობების მდებარეობები' }),
  ).toBe(map)
  expect(pin).not.toBeInTheDocument()
})

it('indicates truncated Jobs GPS results and hides cached pins after a failed refresh', async () => {
  const client = new QueryClient()
  getMapDevices.mockResolvedValueOnce({ devices: [tracker], total: 210 })
  render(
    <QueryClientProvider client={client}>
      <GpsMapToggleLayer actorId="gps-test" enabled onEnabledChange={vi.fn()} />
    </QueryClientProvider>,
  )
  const pin = await screen.findByRole('button', {
    name: /სატესტო ტრეკერი, ბოლო/,
  })
  expect(screen.getByText('ნაჩვენებია 1 / 210 მოწყობილობა.')).toBeVisible()
  // The jobs map is not the GPS list, so the history must not return to it.
  fireEvent.click(pin)
  expect(
    screen.getByRole('link', { name: 'მოწყობილობის ისტორია' }),
  ).toHaveAttribute('data-keeps-list', 'false')
  getMapDevices.mockRejectedValueOnce(new Error('Denied'))
  await act(() => client.refetchQueries())
  expect(
    await screen.findByText('GPS მდებარეობები ვერ ჩაიტვირთა.'),
  ).toBeVisible()
  expect(pin).not.toBeInTheDocument()
})
it('summarises trips and stops, replays the route and submits a two-day calendar selection', async () => {
  // Parked for ten minutes, a four-minute trip east, then parked for fourteen minutes.
  const fix = (minute: number, longitude: number, speedKmh: number) => ({
    fixAt: new Date(Date.UTC(2026, 10, 21, 9, minute)),
    valid: true,
    latitude: 41.71853,
    longitude,
    speedKmh,
  })
  const track = [
    ...[0, 4, 8, 10].map((minute) => fix(minute, 44.74087, 0)),
    fix(11, 44.75, 40),
    fix(12, 44.76, 50),
    fix(13, 44.77, 45),
    fix(14, 44.78, 30),
    ...[15, 19, 23, 27, 30].map((minute) => fix(minute, 44.78, 0)),
  ]
  getHistory.mockResolvedValue({
    device: tracker,
    latestFix: {
      ...track.at(-1),
      satellites: 9,
      cellularSignal: 20,
      odometerKm: 1,
    },
    battery: { percent: 63, fixAt: tracker.position.fixAt },
    track,
    total: 14,
    invalid: 2,
    truncated: false,
  })
  const onSearchChange = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <GpsHistoryPage
        actorId="gps-test"
        deviceId={tracker.id}
        search={{ from: '2026-11-21', to: '2026-11-21', minStop: 5 }}
        onSearchChange={onSearchChange}
      />
    </QueryClientProvider>,
  )
  expect(
    await screen.findByRole('heading', { name: tracker.name }),
  ).toBeVisible()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  const stats = screen.getByRole('region', { name: 'პერიოდის მაჩვენებლები' })
  expect(within(stats).getByText('1 მგზავრობა')).toBeVisible()
  expect(within(stats).getByText('2 არავალიდური')).toBeVisible()
  expect(within(stats).getByText('50 კმ/სთ')).toBeVisible()

  const timeline = screen.getByRole('list', {
    name: 'მგზავრობები და გაჩერებები',
  })
  const entries = within(timeline).getAllByRole('button')
  expect(entries.map((entry) => entry.getAttribute('aria-label'))).toEqual([
    'გაჩერება 1, 13:00 - 13:10, 10 წთ. დაკვრა ამ მომენტიდან',
    'მგზავრობა, 13:10 - 13:15, 5 წთ. დაკვრა ამ მომენტიდან',
    'გაჩერება 2, 13:15 - 13:30, 15 წთ. დაკვრა ამ მომენტიდან',
  ])
  expect(screen.getByText('დაკვრა არ დაწყებულა')).toBeVisible()
  await user.click(entries[1])
  expect(entries[1]).toHaveAttribute('aria-current', 'step')
  expect(screen.getByText('13:10:00')).toBeVisible()
  expect(screen.getByLabelText('მარშრუტის რუკა')).toHaveAttribute(
    'data-frame',
    '41.71853,44.74087',
  )
  await user.click(screen.getByRole('button', { name: 'რუკის გაჩერება 2' }))
  expect(entries[2]).toHaveAttribute('aria-current', 'step')
  expect(screen.getByRole('button', { name: 'მარშრუტის დაკვრა' })).toBeVisible()

  expect(await screen.findByText('ბოლო საკონტროლო სიგნალი')).toBeVisible()
  await user.click(
    await screen.findByRole('button', { name: 'შეცდომის ნახვა' }),
  )
  const errorSheet = await screen.findByRole('dialog', {
    name: 'ბოლო დეკოდირების შეცდომა',
  })
  expect(
    within(errorSheet).getByText('პაკეტის საკონტროლო ჯამი არ ემთხვევა.'),
  ).toBeVisible()
  await user.keyboard('{Escape}')

  expect(
    screen.queryByRole('button', { name: 'ბოლო 7 დღე' }),
  ).not.toBeInTheDocument()
  await user.click(
    screen.getByRole('button', {
      name: format(new Date(2026, 10, 21), 'd MMMM, yyyy', { locale: ka }),
    }),
  )
  for (const day of [20, 22]) {
    await user.click(
      screen.getByRole('button', {
        name: format(new Date(2026, 10, day), 'd MMMM yyyy', { locale: ka }),
      }),
    )
  }
  await user.click(screen.getByRole('button', { name: 'პერიოდის გამოყენება' }))
  expect(onSearchChange).toHaveBeenCalledWith({
    from: '2026-11-20',
    to: '2026-11-22',
    minStop: 5,
  })
})

it('registers a named tracker with its leading zeroes and refreshes the directory', async () => {
  getMapDevices.mockResolvedValue({ devices: [], total: 0 })
  saveDevice.mockReset().mockImplementation(async () => {
    getMapDevices.mockResolvedValue({ devices: [tracker], total: 1 })
    return true
  })
  const user = userEvent.setup()
  showPage(true)
  await user.click(
    screen.getByRole('button', { name: 'მოწყობილობის დამატება' }),
  )
  const editor = await screen.findByRole('dialog', {
    name: 'მოწყობილობის დამატება',
  })
  await user.type(
    within(editor).getByRole('textbox', { name: 'სახელი' }),
    tracker.name,
  )
  await user.type(
    within(editor).getByRole('textbox', {
      name: 'GPS მოწყობილობის იდენტიფიკატორი',
    }),
    tracker.reportedId,
  )
  const phoneInput = within(editor).getByRole('textbox', {
    name: 'ტელეფონის ნომერი',
  })
  expect(phoneInput).toBeRequired()
  await user.click(within(editor).getByRole('button', { name: 'შენახვა' }))
  expect(
    await within(editor).findByText('მიუთითეთ ტელეფონის ნომერი.'),
  ).toBeVisible()
  expect(saveDevice).not.toHaveBeenCalled()
  await user.type(phoneInput, '555 12 34 56')
  await user.click(within(editor).getByRole('button', { name: 'შენახვა' }))
  expect(
    await screen.findByRole('button', { name: `${tracker.name}: მოქმედებები` }),
  ).toBeVisible()
  expect(saveDevice).toHaveBeenCalledWith({
    data: {
      id: null,
      version: null,
      enabled: true,
      name: tracker.name,
      reportedId: tracker.reportedId,
      phone: '+995 555 12 34 56',
    },
  })
})

it('shows the Georgian search placeholder and clears the search input', async () => {
  getMapDevices.mockResolvedValue({ devices: [tracker], total: 1 })
  const onSearch = vi.fn()
  const user = userEvent.setup()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <GpsPage
        actorId="gps-test"
        canManage={false}
        search={gpsSearchSchema.parse({ q: 'ტრეკერი' })}
        onSearch={onSearch}
      />
    </QueryClientProvider>,
  )
  const searchbox = screen.getByRole('searchbox', {
    name: 'მოწყობილობის ძიება',
  })
  expect(searchbox).toHaveAttribute('placeholder', 'ძიება')
  await user.click(screen.getByRole('button', { name: 'ძიების გასუფთავება' }))
  expect(searchbox).toHaveValue('')
  expect(onSearch).toHaveBeenCalledWith({ q: '' }, true)
})

it('requires a valid phone number when editing a GPS device', async () => {
  const withPhone = { ...tracker, phone: '+995 555 12 34 56', version: 2 }
  getMapDevices.mockResolvedValue({ devices: [tracker], total: 1 })
  saveDevice.mockReset().mockImplementation(async () => {
    getMapDevices.mockResolvedValue({ devices: [withPhone], total: 1 })
    return true
  })
  const user = userEvent.setup()
  showPage(true)
  await chooseDeviceAction(user, 'რედაქტირება')
  const editor = await screen.findByRole('dialog', {
    name: 'მოწყობილობის რედაქტირება',
  })
  const phoneInput = within(editor).getByRole('textbox', {
    name: 'ტელეფონის ნომერი',
  })
  expect(phoneInput).toBeRequired()
  expect(within(editor).getByText('+995')).toBeVisible()
  await user.click(within(editor).getByRole('button', { name: 'შენახვა' }))
  expect(
    await within(editor).findByText('მიუთითეთ ტელეფონის ნომერი.'),
  ).toBeVisible()
  expect(saveDevice).not.toHaveBeenCalled()
  await user.type(phoneInput, '123')
  await user.click(within(editor).getByRole('button', { name: 'შენახვა' }))
  expect(
    await within(editor).findByText('მიუთითეთ სწორი ტელეფონის ნომერი.'),
  ).toBeVisible()
  expect(saveDevice).not.toHaveBeenCalled()

  await user.clear(phoneInput)
  await user.type(phoneInput, '555 12 34 56')
  await user.click(within(editor).getByRole('button', { name: 'შენახვა' }))
  expect(await screen.findByText('+995 555 12 34 56')).toBeVisible()
  expect(saveDevice).toHaveBeenCalledWith({
    data: {
      id: tracker.id,
      version: tracker.version,
      enabled: true,
      name: tracker.name,
      reportedId: tracker.reportedId,
      phone: '+995 555 12 34 56',
    },
  })
})

it('shows TK905 4G setup commands with example values and copies them', async () => {
  getMapDevices.mockResolvedValue({ devices: [], total: 0 })
  const user = userEvent.setup()
  showPage(true)
  await user.click(screen.getByRole('button', { name: 'დაყენების ინსტრუქცია' }))
  const guide = await screen.findByRole('dialog', {
    name: 'TK905 4G დაყენება',
  })
  expect(within(guide).queryByRole('textbox')).not.toBeInTheDocument()
  expect(
    within(guide).queryByRole('button', { name: 'მოწყობილობის დამატება' }),
  ).not.toBeInTheDocument()
  expect(
    within(guide).getByLabelText('APN, Magti: apn123456 3g.ge'),
  ).toBeVisible()
  expect(
    within(guide).getByLabelText(
      'სერვერი, დომენით: <SPBSJ*P:BSJGPS*Q:gps.example.com:15505>',
    ),
  ).toBeVisible()
  // Not yet confirmed on our tracker, so it cannot be copied.
  expect(
    within(guide).getByRole('button', { name: 'სერვერი, დომენით: კოპირება' }),
  ).toBeDisabled()

  await user.click(
    within(guide).getByRole('button', {
      name: 'სერვერი, IP მისამართით: კოპირება',
    }),
  )
  await expect(navigator.clipboard.readText()).resolves.toBe(
    'adminip123456 203.0.113.10 15505',
  )

  expect(
    within(guide).getByRole('tab', { name: 'ძირითადი ბრძანებები' }),
  ).toHaveAttribute('aria-selected', 'true')
  expect(within(guide).getByLabelText('მდებარეობა: G123456#')).toBeVisible()
  // The printed manual opens full size, outside the sheet.
  for (const [pages, href] of [
    ['გვერდები 1-6', '/gps/tk905-manual-1.webp'],
    ['გვერდები 7-12', '/gps/tk905-manual-2.webp'],
  ]) {
    const photo = within(guide).getByRole('link', { name: new RegExp(pages) })
    expect(photo).toHaveAttribute('href', href)
    expect(photo).toHaveAttribute('target', '_blank')
  }

  await user.click(
    within(guide).getByRole('tab', { name: 'დამატებითი ბრძანებები' }),
  )
  expect(
    within(guide).getByLabelText('ქარხნული პარამეტრები: begin123456'),
  ).toBeVisible()
  // The warning is visible before the password command is sent.
  expect(
    within(guide).getByText(/ყველა ბრძანებაში 123456-ის ნაცვლად ახალი/),
  ).toBeVisible()
  // Base commands are not repeated among the additional ones.
  for (const base of ['G123456#', 'check123456', 'GPRS123456'])
    expect(within(guide).queryByText(base)).not.toBeInTheDocument()

  expect(screen.queryByText(/5 წუთი უძრაობის შემდეგ/)).not.toBeInTheDocument()
  await user.click(
    within(guide).getByRole('button', {
      name: 'ძილი უძრაობისას: განმარტება',
    }),
  )
  expect(await screen.findByText(/5 წუთი უძრაობის შემდეგ/)).toBeVisible()
})

it('deletes a tracker after confirmation and explains why a busy one is kept', async () => {
  getMapDevices.mockResolvedValue({ devices: [tracker], total: 1 })
  deleteDevice.mockResolvedValueOnce({
    ok: false,
    reason: 'open_jobs',
    openJobs: 2,
  })
  const user = userEvent.setup()
  showPage(true)
  await chooseDeviceAction(user, 'წაშლა')
  const dialog = await screen.findByRole('dialog', {
    name: 'მოწყობილობის წაშლა',
  })
  expect(dialog).toHaveTextContent('სატესტო ტრეკერი')
  expect(dialog).toHaveTextContent('6 თვის შემდეგ')
  expect(deleteDevice).not.toHaveBeenCalled()

  await user.click(within(dialog).getByRole('button', { name: 'წაშლა' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'მიბმულია აქტიურ სამუშაოებზე (2)',
  )

  deleteDevice.mockResolvedValueOnce({ ok: true })
  getMapDevices.mockResolvedValue({ devices: [], total: 0 })
  await user.click(within(dialog).getByRole('button', { name: 'წაშლა' }))
  expect(deleteDevice).toHaveBeenLastCalledWith({
    data: { id: tracker.id, version: tracker.version },
  })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(
    await screen.findByText('GPS მოწყობილობები ჯერ არ არის დამატებული.'),
  ).toBeVisible()
})

it('explains the recording switch only after its info button is pressed', async () => {
  getMapDevices.mockResolvedValue({ devices: [tracker], total: 1 })
  const user = userEvent.setup()
  showPage(true)
  await chooseDeviceAction(user, 'რედაქტირება')
  const recording = await screen.findByRole('switch', {
    name: 'მოწყობილობა ჩართულია',
  })
  expect(screen.queryByText(/ახალი მდებარეობა აღარ ჩაიწერება/)).toBeNull()
  await user.click(
    screen.getByRole('button', { name: 'რა ხდება მოწყობილობის გამორთვისას' }),
  )
  expect(
    await screen.findByText(/ახალი მდებარეობა აღარ ჩაიწერება/),
  ).toBeVisible()
  expect(recording).toBeChecked()
})

it('returns focus to the card menu after its dialog is dismissed', async () => {
  getMapDevices.mockResolvedValue({ devices: [tracker], total: 1 })
  const user = userEvent.setup()
  showPage(true)
  for (const action of ['რედაქტირება', 'წაშლა']) {
    await chooseDeviceAction(user, action)
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: `${tracker.name}: მოქმედებები` }),
      ).toHaveFocus(),
    )
  }
})
