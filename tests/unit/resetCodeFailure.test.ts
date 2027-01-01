import { describe, expect, it } from 'vitest'
import { describeCodeRequestFailure, describeWrongCode } from '../../src/accounts/resetCodeFailure'
import { ApiFailure, type ResetCodeLimit } from '../../src/api/client'

describe('E01-REQ-40: what a wrong code says', () => {
  const wrongCode = (remainingAttempts?: number) => new ApiFailure('refused', [], 0, 422, { remainingAttempts })

  it.each([
    [4, 'Código inválido. Você pode tentar mais 4 vezes.'],
    [2, 'Código inválido. Você pode tentar mais 2 vezes.'],
    [1, 'Código inválido. Você pode tentar mais 1 vez.'],
    [undefined, 'Código inválido.'],
  ])('%s attempts left: "%s"', (remaining, message) => {
    expect(describeWrongCode(wrongCode(remaining))).toBe(message)
  })
})

describe('E01-REQ-42: what a request over the limit says', () => {
  const limited = (limit: ResetCodeLimit, seconds: number) => new ApiFailure('limited', [], seconds, 0, { limit })

  it.each([40, 60])('less than a minute after the last one (%i s left) always says 1 minute', (seconds) => {
    expect(describeCodeRequestFailure(limited('MINUTE', seconds))).toBe(
      'Espere 1 minuto para pedir outro código. O primeiro pode estar a caminho.',
    )
  })

  it.each([
    [41 * 60 + 10, '42 minutos'],
    [60 * 60, '60 minutos'],
    [4 * 60 * 60 + 5 * 60, '5 horas'],
  ])('too many codes, %i seconds left: "%s"', (seconds, wait) => {
    expect(describeCodeRequestFailure(limited('EMAIL', seconds))).toBe(
      `Você já pediu muitos códigos. Espere ${wait} e tente de novo.`,
    )
  })

  it.each([
    [30, '1 minuto'],
    [41 * 60 + 10, '42 minutos'],
    [60 * 60, '60 minutos'],
  ])('too many codes in the network, %i seconds left: "%s"', (seconds, wait) => {
    expect(describeCodeRequestFailure(limited('NETWORK', seconds))).toBe(
      `Muitos códigos foram pedidos nesta rede. Espere ${wait} e tente de novo.`,
    )
  })

  it.each([undefined, 'A_NEW_LIMIT' as ResetCodeLimit])('with the limit "%s", says what the sign-up says', (limit) => {
    expect(describeCodeRequestFailure(new ApiFailure('limited', [], 40, 0, { limit }))).toMatch(/^Não conseguimos falar/)
  })

  it('without internet or with the server down, says what the sign-up says', () => {
    expect(describeCodeRequestFailure(new ApiFailure('offline'))).toMatch(/^Sem internet/)
    expect(describeCodeRequestFailure(new ApiFailure('server'))).toMatch(/^Não conseguimos falar/)
  })
})
