/**
 * Regra da senha, para a tela responder também sem internet. A API confere de novo
 * com a mesma regra, em Password.kt de jandaira-back; mude as duas juntas.
 */
const MINIMUM_LENGTH = 10

const missingParts = [
  { code: 'MISSING_UPPERCASE', pattern: /[A-Z]/ },
  { code: 'MISSING_LOWERCASE', pattern: /[a-z]/ },
  { code: 'MISSING_DIGIT', pattern: /[0-9]/ },
  // Acento e espaço são aceitos, mas não são sinal.
  { code: 'MISSING_SYMBOL', pattern: /[^\p{L}\p{M}\p{N}\s]/u },
]

/** Na ordem da tela, que é a mesma da API. */
const ruleCodes = ['TOO_SHORT', ...missingParts.map(({ code }) => code), 'REPEATED_CHARACTER']

/** Chama o botão pelo nome que o leitor de tela anuncia, e não só pelo desenho. */
export const SHOW_PASSWORD_HINT = 'Toque em Mostrar a senha, o botão do olho,'

export type PasswordRuleState = 'met' | 'missing' | 'repeated'

/** Conta como a pessoa vê: "é" e um emoji simples são um caractere cada. */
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

export function checkPasswordRules(problems: string[]): { code: string; state: PasswordRuleState }[] {
  return ruleCodes.map((code) => ({ code, state: stateOfRule(code, problems) }))
}

function stateOfRule(code: string, problems: string[]): PasswordRuleState {
  if (problems.includes('REQUIRED')) return 'missing'
  if (!problems.includes(code)) return 'met'
  return code === 'REPEATED_CHARACTER' ? 'repeated' : 'missing'
}

/** Com a senha escondida, nunca mostra qual caractere se repetiu. Sem nada a mostrar, não explica. */
export function describeRepeated(password: string, isVisible: boolean): string | undefined {
  const names = nameRepeated(password)
  if (names.length === 0) return undefined
  return isVisible ? `Você repetiu: ${names.join(' ')}` : `${SHOW_PASSWORD_HINT} para ver qual.`
}

/** Fica vazio se só a API achou a repetição ou se o caractere é invisível, como os que compõem alguns emojis. */
function nameRepeated(password: string): string[] {
  const names = findRepeated(charactersOf(password)).map((character) => (/\s/.test(character) ? 'espaço' : character))
  return [...new Set(names)].filter((name) => !/^[\p{M}\p{Cf}]$/u.test(name))
}
