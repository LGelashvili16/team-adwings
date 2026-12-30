import { Badge } from '#/components/ui/badge'
import { tk905Commands, tk905OperatorApns } from '../gps-setup-commands'
import { GpsSetupCommand } from './gps-setup-command'
import { GpsSetupInfo } from './gps-setup-info'
import { GpsSetupLabelledCommand, GpsSetupNote } from './gps-setup-items'
import { GpsSetupManual } from './gps-setup-manual'
import type { ReactNode } from 'react'
import type { GpsSetupInfoTopic } from './gps-setup-info'

const indicatorLights = [
  {
    color: 'ყვითელი',
    variant: 'yellow',
    state: 'ციმციმებს',
    meaning: 'ინტერნეტი არის',
  },
  {
    color: 'ყვითელი',
    variant: 'yellow',
    state: 'ანთია',
    meaning: 'ინტერნეტი არ არის',
  },
  { color: 'ლურჯი', variant: 'sky', state: 'ციმციმებს', meaning: 'GPS არის' },
  { color: 'ლურჯი', variant: 'sky', state: 'ანთია', meaning: 'GPS არ არის' },
] as const

export function GpsSetupSteps() {
  return (
    <div className="flex flex-col gap-5">
      <GpsSetupNote />
      <ol className="flex flex-col" aria-label="დაყენების ნაბიჯები">
        <Step number={1} title="SIM ბარათი">
          <Hint>ინტერნეტი, ზარები და SMS ჩართული, PIN კოდი გამორთული.</Hint>
        </Step>

        <Step number={2} title="ინდიკატორები">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5">
            {indicatorLights.map((light) => (
              <div key={`${light.color}-${light.state}`} className="contents">
                <dt className="flex items-center gap-1.5">
                  <Badge variant={light.variant}>{light.color}</Badge>
                  <span className="text-caption">{light.state}</span>
                </dt>
                <dd className="text-body">{light.meaning}</dd>
              </div>
            ))}
          </dl>
        </Step>

        <Step number={3} title="ადმინისტრატორის ნომერი" info="admin">
          <GpsSetupCommand
            label="ადმინისტრატორის ნომერი"
            command={tk905Commands.admin}
          />
        </Step>

        <Step
          number={4}
          title="APN"
          info="apn"
          badge={<Badge variant="secondary">საჭიროებისას</Badge>}
        >
          {tk905OperatorApns.map(({ operator, apn }) => (
            <GpsSetupLabelledCommand
              key={operator}
              label={operator}
              context="APN"
              command={tk905Commands.apn(apn)}
            />
          ))}
          <Hint>შემდეგ SIM ბარათი ხელახლა ჩადეთ.</Hint>
        </Step>

        <Step number={5} title="სერვერი" info="server">
          <GpsSetupLabelledCommand
            label="IP მისამართით"
            context="სერვერი"
            command={tk905Commands.serverIp}
          />
          <GpsSetupLabelledCommand
            label="დომენით"
            context="სერვერი"
            command={tk905Commands.serverDomain}
            unconfirmed
          />
        </Step>

        <Step number={6} title="ონლაინ რეჟიმი" info="gprs">
          <GpsSetupCommand label="ონლაინ რეჟიმი" command={tk905Commands.gprs} />
        </Step>

        <Step number={7} title="განახლების ინტერვალი" info="upload">
          <GpsSetupCommand
            label="განახლების ინტერვალი"
            command={tk905Commands.upload}
          />
          <Hint>10-დან 300 წამამდე.</Hint>
        </Step>

        <Step number={8} title="შემოწმება" info="check">
          <GpsSetupCommand label="შემოწმება" command={tk905Commands.check} />
        </Step>

        <Step number={9} title="მდებარეობა" last>
          <GpsSetupCommand
            label="მდებარეობა"
            command={tk905Commands.location}
          />
          <Hint>ან დარეკეთ ტრეკერის ნომერზე.</Hint>
        </Step>
      </ol>
      <GpsSetupManual />
    </div>
  )
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-caption">{children}</p>
}

function Step({
  number,
  title,
  info,
  badge,
  last = false,
  children,
}: {
  number: number
  title: string
  /** Adds an info icon that explains the step. */
  info?: GpsSetupInfoTopic
  badge?: ReactNode
  last?: boolean
  children: ReactNode
}) {
  return (
    <li className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 pb-6 last:pb-0">
      {!last && (
        <span
          aria-hidden="true"
          className="absolute top-9 bottom-2 left-3.5 w-px -translate-x-1/2 bg-border"
        />
      )}
      <span
        aria-hidden="true"
        className="flex size-7 items-center justify-center rounded-full border border-border bg-background text-caption font-semibold text-foreground tabular-nums shadow-control-raised"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-col gap-2.5 pt-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-label">
            <span className="sr-only">ნაბიჯი {number}: </span>
            {title}
          </h3>
          {info && <GpsSetupInfo topic={info} />}
          {badge}
        </div>
        {children}
      </div>
    </li>
  )
}
