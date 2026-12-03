export const DEFAULT_ATTENDANCE_DEVICE_NAME = 'დასწრების ბრაუზერი'

function detectPlatform(ua: string): string | null {
  if (/iPhone/i.test(ua)) return 'iPhone'
  if (/iPad/i.test(ua)) return 'iPad'
  if (/Android/i.test(ua)) return 'Android'
  if (/CrOS/i.test(ua)) return 'ChromeOS'
  if (/Windows/i.test(ua)) return 'Windows'
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS'
  if (/Linux/i.test(ua)) return 'Linux'
  return null
}

function detectBrowser(ua: string): string | null {
  if (/SamsungBrowser\//i.test(ua)) return 'Samsung Internet'
  if (/Edg(?:A|iOS)?\//i.test(ua)) return 'Edge'
  if (/OPR\/|Opera/i.test(ua)) return 'Opera'
  if (/Firefox\/|FxiOS\//i.test(ua)) return 'Firefox'
  if (/Chrome\/|CriOS\//i.test(ua)) return 'Chrome'
  if (/Safari\//i.test(ua) && !/Chromium|Android.*wv\b/i.test(ua)) {
    return 'Safari'
  }
  return null
}

/** Formats a short human-readable browser/device label from an HTTP User-Agent header. */
export function formatDeviceNameFromUserAgent(
  userAgent: string | null | undefined,
): string {
  const ua = userAgent?.trim()
  if (!ua) return DEFAULT_ATTENDANCE_DEVICE_NAME
  const browser = detectBrowser(ua)
  const platform = detectPlatform(ua)
  if (browser && platform) return `${browser} · ${platform}`
  if (platform) return platform
  if (browser) return browser
  return DEFAULT_ATTENDANCE_DEVICE_NAME
}

/** Upgrades the generic default name to the detected browser/OS label while preserving explicit names. */
export function resolveAttendanceDeviceName(
  requestedName: string,
  userAgent: string | null | undefined,
): string {
  const trimmed = requestedName.trim()
  if (trimmed && trimmed !== DEFAULT_ATTENDANCE_DEVICE_NAME) {
    return trimmed
  }
  return formatDeviceNameFromUserAgent(userAgent)
}
