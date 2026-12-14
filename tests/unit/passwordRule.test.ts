import { describe, expect, it } from 'vitest'
import { describePasswordProblems, findPasswordProblems } from '../../src/accounts/passwordRule'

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
  ['Bola#77fim', ['REPEATED_CHARACTER'], 'Há caractere repetido.'],
  ['Éola#73fim', ['MISSING_UPPERCASE'], 'Na senha, falta uma letra maiúscula.'],
  ['Bola#٧٣fim', ['MISSING_DIGIT'], 'Na senha, falta um número.'],
  // Nove caracteres: o emoji ocupa duas posições, mas a pessoa digitou um só.
  ['Bola#73f😀', ['TOO_SHORT'], 'Na senha, falta mais 1 caractere.'],
]

describe('password rule', () => {
  it.each(refused)('refuses "%s" naming only what is missing', (password, problems, sentence) => {
    expect(findPasswordProblems(password)).toEqual(problems)
    expect(describePasswordProblems(problems, password)).toBe(sentence)
  })

  it.each(['Bola#73fim', 'Aa#73bcdef', 'Bolaé#73 fim', 'Bola73fim😀'])('accepts "%s"', (password) => {
    expect(findPasswordProblems(password)).toEqual([])
  })

  it('counts an accented letter once, however the device writes it', () => {
    expect(findPasswordProblems('Bolé#73fi')).toEqual(['TOO_SHORT'])
  })

  it('says what is missing and that something repeats', () => {
    expect(describePasswordProblems(findPasswordProblems('aa'), 'aa')).toBe(
      'Na senha, falta mais 8 caracteres, uma letra maiúscula, um número e um sinal. Há caractere repetido.',
    )
  })
})
