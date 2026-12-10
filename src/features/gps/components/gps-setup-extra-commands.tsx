import { tk905Commands } from '../gps-setup-commands'
import { GpsSetupCommand } from './gps-setup-command'
import {
  GpsSetupGroup,
  GpsSetupLabelledCommand,
  GpsSetupNote,
} from './gps-setup-items'
import type { Tk905Command } from '../gps-setup-commands'

/** Everyday TK905 4G commands beyond the initial setup. */
export function GpsSetupExtraCommands() {
  return (
    <div className="flex flex-col gap-6">
      <GpsSetupNote />

      <GpsSetupGroup title="ინფორმაცია">
        <GpsSetupLabelledCommand
          label="მდებარეობა"
          hint="ან დარეკეთ ტრეკერის ნომერზე."
          command={tk905Commands.location}
        />
        <GpsSetupLabelledCommand
          label="პარამეტრები"
          command={tk905Commands.check}
        />
        <GpsSetupLabelledCommand
          label="პაროლის შეცვლა"
          command={tk905Commands.changePassword}
        />
      </GpsSetupGroup>

      <GpsSetupGroup title="განგაშები">
        <TogglePair
          title="სიჩქარის ლიმიტი, კმ/სთ"
          on={tk905Commands.speedOn}
          off={tk905Commands.speedOff}
        />
        <TogglePair
          title="ვიბრაცია"
          on={tk905Commands.shockOn}
          off={tk905Commands.shockOff}
        />
      </GpsSetupGroup>

      <GpsSetupGroup title="რეჟიმები">
        <GpsSetupLabelledCommand
          label="ძილი უძრაობისას"
          hint="ქარხნული რეჟიმი."
          command={tk905Commands.sleepShock}
        />
        <GpsSetupLabelledCommand
          label="ძილი დროით"
          command={tk905Commands.sleepTime}
        />
        <GpsSetupLabelledCommand
          label="მხოლოდ SMS"
          hint="ონლაინ თვალყური ჩერდება."
          command={tk905Commands.smsMode}
        />
        <GpsSetupLabelledCommand
          label="ონლაინ რეჟიმი"
          command={tk905Commands.gprs}
        />
      </GpsSetupGroup>

      <GpsSetupGroup title="სხვა">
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
  on,
  off,
}: {
  title: string
  on: Tk905Command
  off: Tk905Command
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-label">{title}</span>
      <div className="grid gap-2 sm:grid-cols-2">
        <GpsSetupCommand label={`${title}, ჩართვა`} command={on} />
        <GpsSetupCommand label={`${title}, გამორთვა`} command={off} />
      </div>
    </div>
  )
}
