import { describe, expect, it } from 'vitest'
import { checkPasswordRules, describePasswordProblems, findPasswordProblems } from '../../src/accounts/passwordRule'

// Os mesmos exemplos testam a regra na API, em PasswordTest.kt de jandaira-back.
const refused: [password: string, problems: string[], sentence: string][] = [
  ['', ['REQUIRED'], 'Crie uma senha.'],
  ['Bola#73', ['TOO_SHORT'], 'Na senha, falta mais 3 caracteres.'],
  ['bola#73fim', ['MISSING_UPPERCASE'], 'Na senha, falta uma letra maiúscula.'],
  ['BOLA#73FIM', ['MISSING_LOWERCASE'], 'Na senha, falta uma letra minúscula.'],
  ['Bola#sedfi', ['MISSING_DIGIT'], 'Na senha, falta um número.'],
  ['Bolas73fim', ['MISSING_SYMBOL'], 'Na senha, falta um sinal.'],
  ['Bolas 73fi', ['MISSING_SYMBOL'], 'Na senha, falta um sinal.'],
  ['Bolas 73fi', ['MISSING_SYMBOL'], 'Na senha, falta um sinal.'],
  // U+FEFF é um espaço invisível: não pode valer como sinal.
  ['Bolas\uFEFF73fi', ['MISSING_SYMBOL'], 'Na senha, falta um sinal.'],
  ['Bolaé73fim', ['MISSING_SYMBOL'], 'Na senha, falta um sinal.'],
  ['bolas73fim', ['MISSING_UPPERCASE', 'MISSING_SYMBOL'], 'Na senha, falta uma letra maiúscula e um sinal.'],
  ['Bola#77fim', ['REPEATED_CHARACTER'], 'Há caractere repetido. Toque em "Mostrar" para ver qual.'],
  ['Éola#73fim', ['MISSING_UPPERCASE'], 'Na senha, falta uma letra maiúscula.'],
  ['Bola#٧٣fim', ['MISSING_DIGIT'], 'Na senha, falta um número.'],
  // Nove caracteres: o emoji ocupa duas posições, mas a pessoa digitou um só.
  ['Bola#73f😀', ['TOO_SHORT'], 'Na senha, falta mais 1 caractere.'],
]

describe('password rule', () => {
  it.each(refused)('refuses "%s" naming only what is missing', (password, problems, sentence) => {
    expect(findPasswordProblems(password)).toEqual(problems)
    expect(describePasswordProblems(problems, password, false)).toBe(sentence)
  })

  it.each(['Bola#73fim', 'Aa#73bcdef', 'Bolaé#73 fim', 'Bola73fim😀'])('accepts "%s"', (password) => {
    expect(findPasswordProblems(password)).toEqual([])
  })

  it('counts an accented letter once, however the device writes it', () => {
    expect(findPasswordProblems('Bolé#73fi')).toEqual(['TOO_SHORT'])
  })

  it('says what is missing and that something repeats', () => {
    const missing = 'Na senha, falta mais 8 caracteres, uma letra maiúscula, um número e um sinal.'
    const problems = findPasswordProblems('aa')
    expect(describePasswordProblems(problems, 'aa', false)).toBe(
      `${missing} Há caractere repetido. Toque em "Mostrar" para ver qual.`,
    )
    expect(describePasswordProblems(problems, 'aa', true)).toBe(`${missing} Você repetiu: a`)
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
    expect(describePasswordProblems(findPasswordProblems(password), password, true)).toBe(sentence)
  })

  it('never names an empty repetition when only the API found one', () => {
    expect(describePasswordProblems(['REPEATED_CHARACTER'], 'Bola#73fim', true)).toBe('Há caractere repetido.')
  })
})

describe('state of each password rule', () => {
  const statesOf = (password: string) => checkPasswordRules(password).map(({ state }) => state)

  it('follows the order of the problems', () => {
    expect(checkPasswordRules('').map(({ code }) => code)).toEqual([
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
