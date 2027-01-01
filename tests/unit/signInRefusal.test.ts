import { describe, expect, it } from 'vitest'
import { describeRefusal } from '../../src/accounts/signInRefusal'
import { ApiFailure } from '../../src/api/client'

describe('what the sign-in screen says when the API refuses', () => {
  it.each([
    [900, 'Espere 15 minutos'],
    [550, 'Espere 10 minutos'],
    [541, 'Espere 10 minutos'],
    [540, 'Espere 9 minutos'],
    [61, 'Espere 2 minutos'],
    [60, 'Espere 1 minuto'],
    [40, 'Espere 1 minuto'],
    [1, 'Espere 1 minuto'],
  ])('%i seconds left: "%s"', (seconds, wait) => {
    expect(describeRefusal(new ApiFailure('limited', [], seconds))).toBe(
      `Foram muitas tentativas. ${wait} e tente de novo.`,
    )
  })

  it('a wrong e-mail or password keeps its message', () => {
    expect(describeRefusal(new ApiFailure('refused'))).toBe(
      'O e-mail ou a senha não confere. Toque em Mostrar a senha, o botão do olho, e confira. Letra maiúscula e minúscula fazem diferença.',
    )
  })

  it.each(['offline', 'server'] as const)('"%s" is not a refusal', (reason) => {
    expect(describeRefusal(new ApiFailure(reason))).toBeUndefined()
  })
})
