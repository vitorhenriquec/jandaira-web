import { describe, expect, it } from 'vitest'
import { checkCode, describeCodeCheck, normalizeCode } from '../../src/accounts/resetCode'

describe('the code of the message, as the person writes or pastes it', () => {
  it.each(['482913', '482-913', ' 482 913 ', '482\u00a0913', '48 29-13'])('"%s" is 482913', (text) => {
    expect(normalizeCode(text)).toBe('482913')
    expect(checkCode(text)).toEqual({ status: 'ok', code: '482913' })
  })

  it('an empty field asks for the code', () => {
    for (const text of ['', '   ', ' - ']) {
      expect(checkCode(text)).toEqual({ status: 'empty' })
      expect(describeCodeCheck(checkCode(text))).toBe('Escreva o código que chegou por e-mail.')
    }
  })

  it.each([
    ['4829', 'O código tem 6 números. Faltam 2.'],
    ['4', 'O código tem 6 números. Faltam 5.'],
    ['482 91', 'O código tem 6 números. Falta 1.'],
  ])('"%s" says how many are missing', (text, message) => {
    expect(describeCodeCheck(checkCode(text))).toBe(message)
  })

  it('more than 6 numbers is too long', () => {
    expect(checkCode('4829131')).toEqual({ status: 'long' })
    expect(describeCodeCheck(checkCode('4829131'))).toBe('O código tem só 6 números. Confira o que você escreveu.')
  })

  it('a code of 6 has nothing to say: only the API knows if it is right', () => {
    expect(describeCodeCheck(checkCode('482913'))).toBeUndefined()
  })
})
