/**
 * SMS commands for the TKSTAR TK905 4G, shown in the GPS setup guide with
 * example values. Sources: the TKSTAR TK905 and TK905 4G user manuals for the
 * admin, APN, alarm, sleep, time zone and reset commands, and published
 * TK905 4G setup reports for adminip, GPRS, upload, check and the SPBSJ
 * domain command. Every command embeds the factory password 123456.
 */

/** A literal piece of a command, or an example value the user replaces. */
export type Tk905CommandPart = string | { example: string }
export type Tk905Command = Array<Tk905CommandPart>

export const tk905Password = '123456'

const p = tk905Password
const example = (value: string) => ({ example: value })

/** Mobile data APNs of Georgian operators; none needs a username or password. */
export const tk905OperatorApns = [
  // Published on Magti's mobile internet parameters page.
  { operator: 'Magti', apn: '3g.ge' },
  { operator: 'Silknet', apn: 'internet' },
  { operator: 'Cellfie', apn: 'internet' },
] as const

export const tk905Commands = {
  // The manual's example uses the 00 international prefix.
  admin: [`admin${p} `, example('00995599123456')],
  apn: (apn: string): Tk905Command => [`apn${p} ${apn}`],
  // adminip takes an IPv4 address only.
  serverIp: [`adminip${p} `, example('203.0.113.10'), ' ', example('15505')],
  // The TK905 4G (JT808/Huabao firmware) also accepts a server domain name
  // through this BSJ command. Its BSJGPS password is fixed, not the SMS
  // password, and the angle brackets are part of the command.
  serverDomain: [
    '<SPBSJ*P:BSJGPS*Q:',
    example('gps.example.com'),
    ':',
    example('15505'),
    '>',
  ],
  gprs: [`GPRS${p}`],
  upload: [`upload${p} `, example('30')],
  check: [`check${p}`],
  location: [`G${p}#`],
  changePassword: [`password${p} `, example('888888')],
  speedOn: [`speed${p} `, example('080')],
  speedOff: [`nospeed${p}`],
  shockOn: [`shock${p}`],
  shockOff: [`noshock${p}`],
  sleepShock: [`sleep${p} shock`],
  sleepTime: [`sleep${p} time`],
  smsMode: [`SMS${p}`],
  timezone: [`timezone${p} `, example('+4')],
  factoryReset: [`begin${p}`],
} satisfies Record<string, Tk905Command | ((apn: string) => Tk905Command)>

export function tk905CommandText(command: Tk905Command) {
  return command
    .map((part) => (typeof part === 'string' ? part : part.example))
    .join('')
}
