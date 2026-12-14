import { describe, expect, it } from 'vitest'
import { checkSignIn, findFirstWithError } from '../../src/accounts/signInForm'

describe('what the sign-in screen checks without the API', () => {
  it.each([
    ['', 'Escreva seu e-mail.'],
    ['   ', 'Escreva seu e-mail.'],
    ['ana@exemplo', 'O e-mail está incompleto. Escreva como neste exemplo: nome@exemplo.com'],
    [' Ana@Exemplo.com ', undefined],
  ])('e-mail "%s"', (email, message) => {
    expect(checkSignIn({ email, password: 'x' }).email).toBe(message)
  })

  it('the password only cannot be empty: the rule is not checked', () => {
    expect(checkSignIn({ email: 'ana@exemplo.com', password: '' }).password).toBe('Escreva sua senha.')
    expect(checkSignIn({ email: 'ana@exemplo.com', password: 'curta' }).password).toBeUndefined()
  })

  it('the first error is the first on the screen', () => {
    expect(findFirstWithError(checkSignIn({ email: '', password: '' }))).toBe('email')
    expect(findFirstWithError(checkSignIn({ email: 'ana@exemplo.com', password: '' }))).toBe('password')
    expect(findFirstWithError(checkSignIn({ email: 'ana@exemplo.com', password: 'x' }))).toBeUndefined()
  })
})
