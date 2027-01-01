import { describe, expect, it } from 'vitest'
import {
  describeConfirmationRequestFailure,
  isAlreadyConfirmed,
  isSessionEnded,
} from '../../src/accounts/confirmationRequestFailure'
import { ApiFailure } from '../../src/api/client'

describe('what "Enviar a mensagem de novo" says when the message is not asked', () => {
  it.each([
    [30, '1 minuto'],
    [59 * 60, '59 minutos'],
    [5 * 60 * 60, '5 horas'],
  ])('%i seconds left: "%s"', (seconds, wait) => {
    expect(describeConfirmationRequestFailure(new ApiFailure('limited', [], seconds))).toBe(
      `Espere ${wait} para pedir outra mensagem. Olhe também a caixa de spam.`,
    )
  })

  it('only 401 means the session is over', () => {
    expect(isSessionEnded(new ApiFailure('refused', [], 0, 401))).toBe(true)
    expect(isSessionEnded(new ApiFailure('refused', [], 0, 409))).toBe(false)
    expect(isSessionEnded(new ApiFailure('offline'))).toBe(false)
  })

  it('without internet or with the server down, says what the sign-up says', () => {
    expect(describeConfirmationRequestFailure(new ApiFailure('offline'))).toMatch(/^Sem internet/)
    expect(describeConfirmationRequestFailure(new ApiFailure('server'))).toMatch(/^Não conseguimos falar/)
  })

  it('only 409 means the e-mail is already confirmed', () => {
    expect(isAlreadyConfirmed(new ApiFailure('refused', [], 0, 409))).toBe(true)
    expect(isAlreadyConfirmed(new ApiFailure('refused', [], 0, 401))).toBe(false)
    expect(isAlreadyConfirmed(new ApiFailure('server'))).toBe(false)
  })
})
