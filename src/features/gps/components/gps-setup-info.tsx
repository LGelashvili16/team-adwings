import { InfoPopover } from '#/components/common/info-popover'
import type { ReactNode } from 'react'

/**
 * Explanations of the TK905 4G commands whose names do not explain themselves.
 * Admin, APN, alarm and sleep behavior comes from the TKSTAR TK905 manuals.
 * The manuals do not cover the server, online mode, interval and check
 * commands, so those texts state only what published setup reports confirm.
 */
const topics = {
  admin: {
    name: 'ადმინისტრატორის ნომერი',
    title: 'რისთვის არის ადმინისტრატორის ნომერი',
    text: (
      <>
        <p>
          ამ ნომერზე მოდის განგაშის SMS: სიჩქარე, ვიბრაცია და დაბალი ბატარეა.
        </p>
        <p>
          დაყენების შემდეგ ტრეკერი SMS ბრძანებებს მხოლოდ ამ ნომრიდან იღებს.
          მიუთითეთ თქვენი ნომერი და არა ტრეკერის SIM ბარათის.
        </p>
      </>
    ),
  },
  apn: {
    name: 'APN',
    title: 'რისთვის არის საჭირო APN',
    text: (
      <>
        <p>
          APN მობილური ოპერატორის ინტერნეტის პარამეტრია. სწორი APN-ის გარეშე
          ტრეკერი კოორდინატებს სერვერზე ვერ გაგზავნის.
        </p>
        <p>
          გაგზავნეთ მხოლოდ თქვენი ოპერატორის ბრძანება, თუ ყვითელი ინდიკატორი
          ანთია და არ ციმციმებს.
        </p>
      </>
    ),
  },
  server: {
    name: 'სერვერი',
    title: 'რას ნიშნავს სერვერის მისამართი',
    text: (
      <>
        <p>
          ტრეკერი კოორდინატებს ამ მისამართსა და პორტზე გზავნის. პორტი GPS
          მიმღებისაა და არა ვებსაიტის.
        </p>
        <p>
          ეს ბრძანება მხოლოდ IP მისამართს იღებს. დომენის ბრძანება ჩვენს ტრეკერზე
          ჯერ არ არის დადასტურებული, ამიტომ გამოიყენეთ IP.
        </p>
      </>
    ),
  },
  gprs: {
    name: 'ონლაინ რეჟიმი',
    title: 'რას რთავს ონლაინ რეჟიმი',
    text: (
      <p>
        ტრეკერი კოორდინატებს მობილური ინტერნეტით სერვერზე აგზავნის. ამის გარეშე
        მისი მდებარეობა რუკაზე არ განახლდება.
      </p>
    ),
  },
  upload: {
    name: 'განახლების ინტერვალი',
    title: 'როგორ ავირჩიოთ განახლების ინტერვალი',
    text: (
      <>
        <p>
          რიცხვი წამებია: 30 ნიშნავს, რომ ტრეკერი კოორდინატს ყოველ 30 წამში
          აგზავნის.
        </p>
        <p>
          მოკლე ინტერვალი მარშრუტს უფრო ზუსტად აჩვენებს, მაგრამ ბატარეასა და
          ინტერნეტს მეტს ხარჯავს.
        </p>
      </>
    ),
  },
  check: {
    name: 'შემოწმება',
    title: 'რას აჩვენებს შემოწმების პასუხი',
    text: (
      <p>
        ტრეკერი SMS-ით აბრუნებს შენახულ პარამეტრებს. შეადარეთ ისინი წინა
        ნაბიჯებში გაგზავნილ მნიშვნელობებს. პასუხის შემადგენლობა შეიძლება
        ტრეკერის ვერსიის მიხედვით განსხვავდებოდეს.
      </p>
    ),
  },
  speed: {
    name: 'სიჩქარის ლიმიტი',
    title: 'როდის მოდის სიჩქარის განგაში',
    text: (
      <>
        <p>
          ლიმიტის გადაჭარბებისას ადმინისტრატორის ნომერზე ყოველ 5 წუთში მოდის SMS
          „speed alarm!“. სიჩქარე სამი ციფრით იწერება: 80 კმ/სთ არის 080.
        </p>
        <p>განგაში მხოლოდ „ძილი უძრაობისას“ რეჟიმში მუშაობს.</p>
      </>
    ),
  },
  shock: {
    name: 'ვიბრაცია',
    title: 'როდის მოდის ვიბრაციის განგაში',
    text: (
      <p>
        თუ ტრეკერი 5 წუთი უძრავად იდგა და შემდეგ შეირხა, ადმინისტრატორის ნომერზე
        მოდის SMS „sensor alarm!“.
      </p>
    ),
  },
  sleepShock: {
    name: 'ძილი უძრაობისას',
    title: 'როგორ მუშაობს ძილი უძრაობისას',
    text: (
      <>
        <p>
          5 წუთი უძრაობის შემდეგ ტრეკერი GPS-ს თიშავს და ბატარეას ზოგავს.
          აღვიძებს ვიბრაცია, SMS ან ზარი.
        </p>
        <p>მანქანისთვის ეს რეჟიმი ჯობს: დაძვრისას ტრეკერი თავისით იღვიძებს.</p>
      </>
    ),
  },
  sleepTime: {
    name: 'ძილი დროით',
    title: 'როგორ მუშაობს ძილი დროით',
    text: (
      <>
        <p>
          ტრეკერი გაღვიძების შემდეგ მხოლოდ 5 წუთი მუშაობს, მერე GPS-ს თიშავს და
          ისევ იძინებს. აღვიძებს SMS ან ზარი.
        </p>
        <p>
          ბატარეას ზოგავს, მაგრამ ძილის დროს რუკაზე ახალი კოორდინატები არ ჩანს.
        </p>
      </>
    ),
  },
} satisfies Record<string, { name: string; title: string; text: ReactNode }>

export type GpsSetupInfoTopic = keyof typeof topics

/** Bare info icon beside a command label that opens its explanation. */
export function GpsSetupInfo({ topic }: { topic: GpsSetupInfoTopic }) {
  const { name, title, text } = topics[topic]
  return (
    // The negative margin keeps rows with an icon as tall as rows without one.
    <span className="-my-1 inline-flex">
      <InfoPopover plain label={`${name}: განმარტება`} title={title}>
        {text}
      </InfoPopover>
    </span>
  )
}
