import { tk905Commands, tk905Password } from '../gps-setup-commands'
import { GpsSetupCommand } from './gps-setup-command'
import { GpsSetupInfo } from './gps-setup-info'
import {
  GpsSetupGroup,
  GpsSetupLabelledCommand,
  GpsSetupNote,
} from './gps-setup-items'
import type { Tk905Command } from '../gps-setup-commands'
import type { GpsSetupInfoTopic } from './gps-setup-info'

/** Optional TK905 4G commands; none of them repeats a base command. */
export function GpsSetupExtraCommands() {
  return (
    <div className="flex flex-col gap-6">
      <GpsSetupNote />

      <GpsSetupGroup title="განგაშები">
        <TogglePair
          title="სიჩქარის ლიმიტი, კმ/სთ"
          info="speed"
          on={tk905Commands.speedOn}
          off={tk905Commands.speedOff}
        />
        <TogglePair
          title="ვიბრაცია"
          info="shock"
          on={tk905Commands.shockOn}
          off={tk905Commands.shockOff}
        />
      </GpsSetupGroup>

      <GpsSetupGroup title="რეჟიმები">
        <GpsSetupLabelledCommand
          label="ძილი უძრაობისას"
          info="sleepShock"
          hint="ქარხნული რეჟიმი."
          command={tk905Commands.sleepShock}
        />
        <GpsSetupLabelledCommand
          label="ძილი დროით"
          info="sleepTime"
          command={tk905Commands.sleepTime}
        />
        <GpsSetupLabelledCommand
          label="მხოლოდ SMS"
          hint="ონლაინ თვალყური ჩერდება. დასაბრუნებლად გამოიყენეთ „ონლაინ რეჟიმი“ ძირითადი ბრძანებებიდან."
          command={tk905Commands.smsMode}
        />
      </GpsSetupGroup>

      <GpsSetupGroup title="სხვა">
        <GpsSetupLabelledCommand
          label="პაროლის შეცვლა"
          hint={
            <span className="text-destructive">
              შეცვლის შემდეგ ყველა ბრძანებაში {tk905Password}-ის ნაცვლად ახალი
              პაროლი ჩაწერეთ. აქედან დაკოპირებულ ბრძანებებს ძველი პაროლი აქვს.
            </span>
          }
          command={tk905Commands.changePassword}
        />
        <GpsSetupLabelledCommand
          label="დროის სარტყელი"
          hint="SMS პასუხებში ნაჩვენები დრო."
          command={tk905Commands.timezone}
        />
        <GpsSetupLabelledCommand
          label="ქარხნული პარამეტრები"
          hint={
            <span className="text-destructive">
              APN-ის გარდა ყველა პარამეტრი წაიშლება.
            </span>
          }
          command={tk905Commands.factoryReset}
        />
      </GpsSetupGroup>
    </div>
  )
}

function TogglePair({
  title,
  info,
  on,
  off,
}: {
  title: string
  info: GpsSetupInfoTopic
  on: Tk905Command
  off: Tk905Command
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-2 text-label">
        {title}
        <GpsSetupInfo topic={info} />
      </span>
      <div className="grid gap-2 sm:grid-cols-2">
        <GpsSetupCommand label={`${title}, ჩართვა`} command={on} />
        <GpsSetupCommand label={`${title}, გამორთვა`} command={off} />
      </div>
    </div>
  )
}
