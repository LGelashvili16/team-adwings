export const schedulingContent = {
  schedule: {
    title: 'ჩემი განრიგი',
    description: 'თქვენი ცვლები და დაგეგმილი სამუშაოები.',
  },
  manageSchedule: {
    title: 'სამუშაო განრიგი',
    description: 'კომპანიის სამუშაო განრიგი, დასწრების წესები და შეხსენებები.',
  },
} as const
/** ISO weekday names, Monday first (index = weekday - 1). */
export const weekdayLabels = [
  'ორშაბათი',
  'სამშაბათი',
  'ოთხშაბათი',
  'ხუთშაბათი',
  'პარასკევი',
  'შაბათი',
  'კვირა',
]
export const workLocationLabel = (remote: boolean) =>
  remote ? 'დისტანციურად' : 'ადგილზე'
