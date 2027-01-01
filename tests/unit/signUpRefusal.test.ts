import { describe, expect, it } from 'vitest'
import { describeSignUpRefusal } from '../../src/accounts/signUpRefusal'
import { ApiFailure, type SignUpLimit } from '../../src/api/client'

const WAITS = [
  [550, '10 minutos'],
  [40, '1 minuto'],
  [3600, '60 minutos'],
] as const

describe('E01-REQ-32: what the sign-up says when the network must wait', () => {
  const limited = (seconds: number, limit?: SignUpLimit) => new ApiFailure('limited', [], seconds, 0, { limit })

  it.each(WAITS)('too many accounts, %i seconds left: "%s"', (seconds, wait) => {
    expect(describeSignUpRefusal(limited(seconds, 'ACCOUNTS'))).toBe(
      `Muitas contas foram criadas nesta rede. Espere ${wait} e tente de novo.`,
    )
  })

  it.each(WAITS)('too many used e-mails, or a limit it does not know, %i seconds left: "%s"', (seconds, wait) => {
    for (const limit of ['USED_EMAILS', undefined, 'A_NEW_LIMIT' as SignUpLimit] as const) {
      expect(describeSignUpRefusal(limited(seconds, limit))).toBe(
        `Foram muitas tentativas. Espere ${wait} e tente de novo.`,
      )
    }
  })

  it.each(['offline', 'server', 'refused'] as const)('"%s" is not a limit', (reason) => {
    expect(describeSignUpRefusal(new ApiFailure(reason))).toBeUndefined()
  })
})
