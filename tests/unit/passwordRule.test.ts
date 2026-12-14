import { describe, expect, it } from 'vitest'
import { checkPasswordRules, describeRepeated, findPasswordProblems } from '../../src/accounts/passwordRule'

// Os mesmos exemplos testam a regra na API, em PasswordTest.kt de jandaira-back.
const refused: [password: string, problems: string[]][] = [
  ['', ['REQUIRED']],
  ['Bola#73', ['TOO_SHORT']],
  ['bola#73fim', ['MISSING_UPPERCASE']],
  ['BOLA#73FIM', ['MISSING_LOWERCASE']],
  ['Bola#sedfi', ['MISSING_DIGIT']],
  ['Bolas73fim', ['MISSING_SYMBOL']],
  ['Bolas 73fi', ['MISSING_SYMBOL']],
  ['Bolas 73fi', ['MISSING_SYMBOL']],
  // U+FEFF é um espaço invisível: não pode valer como sinal.
  ['Bolas\uFEFF73fi', ['MISSING_SYMBOL']],
  ['Bolaé73fim', ['MISSING_SYMBOL']],
  ['bolas73fim', ['MISSING_UPPERCASE', 'MISSING_SYMBOL']],
  ['Bola#77fim', ['REPEATED_CHARACTER']],
  ['Éola#73fim', ['MISSING_UPPERCASE']],
  ['Bola#٧٣fim', ['MISSING_DIGIT']],
  // Nove caracteres: o emoji ocupa duas posições, mas a pessoa digitou um só.
  ['Bola#73f😀', ['TOO_SHORT']],
]

describe('password rule', () => {
  it.each(refused)('refuses "%s" for what is missing', (password, problems) => {
    expect(findPasswordProblems(password)).toEqual(problems)
  })

  it.each(['Bola#73fim', 'Aa#73bcdef', 'Bolaé#73 fim', 'Bola73fim😀'])('accepts "%s"', (password) => {
    expect(findPasswordProblems(password)).toEqual([])
  })

  it('counts an accented letter once, however the device writes it', () => {
    expect(findPasswordProblems('Bolé#73fi')).toEqual(['TOO_SHORT'])
  })

  it('does not name what repeats while the password is hidden', () => {
    expect(describeRepeated('Bola#77fim', false)).toBe('Toque em Mostrar a senha, o botão do olho, para ver qual.')
  })

  it.each([
    ['Bola#77fim', 'Você repetiu: 7'],
    ['Boola#77fi', 'Você repetiu: o 7'],
    // A ordem é a da senha, não a da repetição.
    ['Bo7la#7ofi', 'Você repetiu: o 7'],
    ['Bola#777fi', 'Você repetiu: 7'],
    ['Bo la #73f', 'Você repetiu: espaço'],
    // Espaço comum e espaço que não quebra a linha: para a pessoa, os dois são "espaço".
    ['B  l\u00A0\u00A0#73fi', 'Você repetiu: espaço'],
  ])('names what repeats in "%s" when the password is visible', (password, sentence) => {
    expect(describeRepeated(password, true)).toBe(sentence)
  })

  it('never names an empty repetition when only the API found one', () => {
    expect(describeRepeated('Bola#73fim', true)).toBeUndefined()
    expect(describeRepeated('Bola#73fim', false)).toBeUndefined()
  })

  it('never names a character that nobody can see', () => {
    // Os dois emojis trazem o mesmo código invisível, U+FE0F.
    expect(describeRepeated('Bola73fi\u2764\uFE0F\u2600\uFE0F', true)).toBeUndefined()
  })
})

describe('state of each password rule', () => {
  const statesOf = (password: string) => checkPasswordRules(findPasswordProblems(password)).map(({ state }) => state)

  it('follows the order of the problems', () => {
    expect(checkPasswordRules(findPasswordProblems('')).map(({ code }) => code)).toEqual([
      'TOO_SHORT',
      'MISSING_UPPERCASE',
      'MISSING_LOWERCASE',
      'MISSING_DIGIT',
      'MISSING_SYMBOL',
      'REPEATED_CHARACTER',
    ])
  })

  it.each([
    ['', ['missing', 'missing', 'missing', 'missing', 'missing', 'missing']],
    ['B', ['missing', 'met', 'missing', 'missing', 'missing', 'met']],
    ['Bola#73', ['missing', 'met', 'met', 'met', 'met', 'met']],
    ['Bola#73fim', ['met', 'met', 'met', 'met', 'met', 'met']],
    ['ola#73fim', ['missing', 'missing', 'met', 'met', 'met', 'met']],
    ['Bola#77fim', ['met', 'met', 'met', 'met', 'met', 'repeated']],
  ])('of "%s"', (password, states) => {
    expect(statesOf(password)).toEqual(states)
  })
})
