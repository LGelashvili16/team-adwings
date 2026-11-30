import { parseArgs } from 'node:util'
import {
  bootstrapAdmin,
  recoverAdminCode,
} from '../src/features/access/server/access.service.server'

const { values } = parseArgs({
  options: {
    code: { type: 'string' },
    name: { type: 'string' },
    email: { type: 'string', default: '' },
    recover: { type: 'boolean', default: false },
    reason: { type: 'string', default: '' },
  },
})
try {
  const result = values.recover
    ? await recoverAdminCode({ code: values.code ?? '', reason: values.reason })
    : await bootstrapAdmin({
        code: values.code ?? '',
        name: values.name ?? '',
        contactEmail: values.email,
      })
  // Deliberate one-time handoff to the operator, never emitted by application logging.
  process.stdout.write(
    `ადმინისტრატორის შესვლის სახელი: ${values.code}\nერთჯერადი კოდი (მხოლოდ ერთხელ): ${result.code}\nვადა: ${result.expiresAt}\nგახსენით ${result.purpose === 'activation' ? '/auth/register' : '/auth/reset-password'} და თავად აირჩიეთ პაროლი.\n`,
  )
  process.exit(0)
} catch {
  process.stderr.write(
    values.recover
      ? 'ადმინისტრატორის აღდგენა ვერ მოხერხდა. გადაამოწმეთ მონაცემები და მიზეზი.\n'
      : 'პირველი ადმინისტრატორის შექმნა ვერ მოხერხდა. გადაამოწმეთ მონაცემები და დარწმუნდით, რომ პრივილეგირებული ანგარიში ჯერ არ არსებობს.\n',
  )
  process.exit(1)
}
