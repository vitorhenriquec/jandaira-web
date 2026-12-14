/**
 * Regra da senha, para a tela responder também sem internet. A API confere de novo
 * com a mesma regra, em Password.kt de jandaira-back; mude as duas juntas.
 */
const MINIMUM_LENGTH = 10

const missingParts = [
  { code: 'MISSING_UPPERCASE', pattern: /[A-Z]/, text: 'uma letra maiúscula' },
  { code: 'MISSING_LOWERCASE', pattern: /[a-z]/, text: 'uma letra minúscula' },
  { code: 'MISSING_DIGIT', pattern: /[0-9]/, text: 'um número' },
  // Acento e espaço são aceitos, mas não são sinal.
  { code: 'MISSING_SYMBOL', pattern: /[^\p{L}\p{M}\p{N}\s]/u, text: 'um sinal' },
]

/** Na ordem da tela, que é a mesma da API. */
const ruleCodes = ['TOO_SHORT', ...missingParts.map(({ code }) => code), 'REPEATED_CHARACTER']

export type PasswordRuleState = 'met' | 'missing' | 'repeated'

/** Conta como a pessoa vê: "é" e um emoji são um caractere cada. */
function charactersOf(password: string): string[] {
  return [...password.normalize('NFC')]
}

function findRepeated(characters: string[]): string[] {
  return [...new Set(characters)].filter((one) => characters.indexOf(one) !== characters.lastIndexOf(one))
}

/** Devolve os mesmos códigos da API, na mesma ordem. */
export function findPasswordProblems(password: string): string[] {
  if (password === '') return ['REQUIRED']
  const characters = charactersOf(password)
  const normalized = characters.join('')
  return [
    ...(characters.length < MINIMUM_LENGTH ? ['TOO_SHORT'] : []),
    ...missingParts.filter(({ pattern }) => !pattern.test(normalized)).map(({ code }) => code),
    ...(findRepeated(characters).length > 0 ? ['REPEATED_CHARACTER'] : []),
  ]
}

/** A API pode mandar um código que esta versão da tela ainda não conhece. */
export function isPasswordProblem(code: string): boolean {
  return code === 'REQUIRED' || ruleCodes.includes(code)
}

export function checkPasswordRules(password: string): { code: string; state: PasswordRuleState }[] {
  const problems = findPasswordProblems(password)
  return ruleCodes.map((code) => ({ code, state: stateOfRule(code, problems) }))
}

function stateOfRule(code: string, problems: string[]): PasswordRuleState {
  if (problems.includes('REQUIRED')) return 'missing'
  if (!problems.includes(code)) return 'met'
  return code === 'REPEATED_CHARACTER' ? 'repeated' : 'missing'
}

/** Diz só o que falta. Com a senha escondida, nunca mostra qual caractere se repetiu. */
export function describePasswordProblems(problems: string[], password: string, isVisible: boolean): string {
  if (problems.includes('REQUIRED')) return 'Crie uma senha.'
  const missing = [
    ...(problems.includes('TOO_SHORT') ? [describeMissingLength(password)] : []),
    ...missingParts.filter(({ code }) => problems.includes(code)).map(({ text }) => text),
  ]
  const sentences = [
    ...(missing.length > 0 ? [`Na senha, falta ${joinInWords(missing)}.`] : []),
    ...(problems.includes('REPEATED_CHARACTER') ? [describeRepeated(password, isVisible)] : []),
  ]
  return sentences.join(' ')
}

function describeMissingLength(password: string): string {
  const missing = MINIMUM_LENGTH - charactersOf(password).length
  return missing === 1 ? 'mais 1 caractere' : `mais ${missing} caracteres`
}

function describeRepeated(password: string, isVisible: boolean): string {
  if (!isVisible) return 'Há caractere repetido. Toque em "Mostrar" para ver qual.'
  const names = findRepeated(charactersOf(password)).map((character) => (/\s/.test(character) ? 'espaço' : character))
  // A API pode achar uma repetição que a tela não acha.
  if (names.length === 0) return 'Há caractere repetido.'
  return `Você repetiu: ${[...new Set(names)].join(' ')}`
}

function joinInWords(parts: string[]): string {
  return new Intl.ListFormat('pt-BR', { type: 'conjunction' }).format(parts)
}
