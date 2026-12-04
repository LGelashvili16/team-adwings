import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ATTENDANCE_DEVICE_NAME,
  formatDeviceNameFromUserAgent,
  resolveAttendanceDeviceName,
} from './device-label'

describe('device-label', () => {
  it('detects Chrome on Android', () => {
    expect(
      formatDeviceNameFromUserAgent(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome · Android')
  })

  it('detects Safari on iPhone', () => {
    expect(
      formatDeviceNameFromUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari · iPhone')
  })

  it('detects Chrome on iPhone (CriOS)', () => {
    expect(
      formatDeviceNameFromUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Chrome · iPhone')
  })

  it('detects Edge on Windows and Safari on iPad', () => {
    expect(
      formatDeviceNameFromUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
      ),
    ).toBe('Edge · Windows')
    expect(
      formatDeviceNameFromUserAgent(
        'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari · iPad')
  })

  it('falls back to the default Georgian label when User-Agent is missing', () => {
    expect(formatDeviceNameFromUserAgent(null)).toBe(
      DEFAULT_ATTENDANCE_DEVICE_NAME,
    )
    expect(formatDeviceNameFromUserAgent('')).toBe(
      DEFAULT_ATTENDANCE_DEVICE_NAME,
    )
  })

  it('upgrades generic default names while preserving explicit names', () => {
    const ua =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    expect(
      resolveAttendanceDeviceName(DEFAULT_ATTENDANCE_DEVICE_NAME, ua),
    ).toBe('Chrome · macOS')
    expect(resolveAttendanceDeviceName('საწყობის პლანშეტი', ua)).toBe(
      'საწყობის პლანშეტი',
    )
  })
})
