import type { Permission } from '#/lib/authorization/permissions'

export const permissionLabels: Record<Permission, string> = {
  'jobs.complete.manage': 'სხვისი ან აუღებელი სამუშაოს დასრულება',
  'jobs.edit.all': 'ყველა სამუშაოს რედაქტირება და თავიდან დაგეგმვა',
  'jobs.assign':
    'სამუშაოზე თანამშრომლების, გუნდისა და GPS მოწყობილობის დანიშვნა',
  'attendance.devices.manage': 'დასწრების მოწყობილობების დადასტურება',
  'attendance.devices.approve.self':
    'საკუთარი დასწრების მოწყობილობის დადასტურება',
  'attendance.clock.assist':
    'თანამშრომლის ნაცვლად შესვლისა და გასვლის აღრიცხვა',
  'announcements.manage': 'განცხადებების გამოქვეყნება',
  'complaints.review.all': 'საჩივრების მართვა',
  'complaints.review.assigned': 'მინიჭებული საჩივრების განხილვა',
  'complaints.read.confidential': 'კონფიდენციალური საჩივრების ნახვა',
  'manage.access': 'მართვის განყოფილების გახსნა',
  'attendance.read.team': 'მინიჭებული თანამშრომლების დასწრების ნახვა',
  'attendance.read.all': 'კომპანიის დასწრებისა და საათების ნახვა',
  'attendance.review.team': 'დასწრების განხილვა და შესწორება',
  'attendance.review.self': 'საკუთარი დასწრების დადასტურება',
  'attendance.record.manage': 'დასწრების ხელით აღრიცხვა',
  'attendance.correct.self': 'საკუთარი დასწრების დროის შესწორება',
  'attendance.correct.all': 'კომპანიის დასწრების დროის შესწორება',
  'timesheets.review.team': 'მინიჭებული თანამშრომლების საათების ნახვა',
  'teams.manage': 'წარმოების გუნდების მართვა',
  'jobs.manage': 'სამუშაოების მართვა',
  'jobs.claim': 'სამუშაოს აღება',
  'gps.read': 'GPS მოწყობილობებისა და მდებარეობების ნახვა',
  'gps.manage': 'GPS მოწყობილობების მართვა',
  'employees.manage': 'თანამშრომლებისა და ანგარიშების მართვა',
  'employees.employment.manage':
    'თანამშრომლის დამატება და დასაქმების პერიოდების მართვა',
  'leave.review': 'შვებულების განხილვა',
  'business_trips.manage': 'მივლინებების მართვა',
  'guide.read': 'სისტემის სახელმძღვანელოს ნახვა',
  'admin.access': 'ადმინისტრირების განყოფილების გახსნა',
  'users.manage': 'ყველა ანგარიშის წვდომის მართვა',
  'roles.manage': 'როლებისა და უფლებების მინიჭება',
  'company.configure': 'კომპანიის ოფისის მდებარეობის შეცვლა რუკაზე',
  'attendance.configure':
    'სამუშაო განრიგის, არასამუშაო დღეებისა და დასწრების წესების მართვა',
  'leave.configure': 'შვებულების წესების მართვა',
  'leave.allowance.manage.self':
    'საკუთარი Day off-ისა და შვებულების ლიმიტების შეცვლა',
  'payroll.configure': 'ხელფასის წესების მართვა',
  'payroll.read.all': 'თანამშრომლების ხელფასების ნახვა',
  'payroll.terms.manage': 'თანამშრომლების ხელფასების განსაზღვრა',
  'payroll.terms.manage.self': 'საკუთარი ხელფასის განსაზღვრა',
  'payroll.manage': 'თვის სახელფასო უწყისის მართვა',
  'payroll.attendance.review':
    'დასწრებით ხელფასების გადამოწმება და დასვენების დღის წესები',
  'payroll.gps.review': 'GPS საათების დადასტურება ხელფასში',
  'security.configure': 'უსაფრთხოების პოლიტიკის მართვა',
  'notifications.configure': 'შეტყობინებების პარამეტრების მართვა',
}
