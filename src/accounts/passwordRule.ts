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

/** Conta como a pessoa vê: "é" e um emoji são um caractere cada. */
function charactersOf(password: string): string[] {
  return [...password.normalize('NFC')]
}

/** Devolve os mesmos códigos da API, na mesma ordem. */
export function findPasswordProblems(password: string): string[] {
  if (password === '') return ['REQUIRED']
  const characters = charactersOf(password)
  const normalized = characters.join('')
  return [
    ...(characters.length < MINIMUM_LENGTH ? ['TOO_SHORT'] : []),
    ...missingParts.filter(({ pattern }) => !pattern.test(normalized)).map(({ code }) => code),
    ...(new Set(characters).size < characters.length ? ['REPEATED_CHARACTER'] : []),
  ]
}

/** Diz só o que falta. Nunca mostra qual caractere se repetiu, porque a senha está escondida. */
export function describePasswordProblems(problems: string[], password: string): string {
  if (problems.includes('REQUIRED')) return 'Crie uma senha.'
  const missing = [
    ...(problems.includes('TOO_SHORT') ? [describeMissingLength(password)] : []),
    ...missingParts.filter(({ code }) => problems.includes(code)).map(({ text }) => text),
  ]
  const sentences = [
    ...(missing.length > 0 ? [`Na senha, falta ${joinInWords(missing)}.`] : []),
    ...(problems.includes('REPEATED_CHARACTER') ? ['Há caractere repetido.'] : []),
  ]
  return sentences.join(' ')
}

function describeMissingLength(password: string): string {
  const missing = MINIMUM_LENGTH - charactersOf(password).length
  return missing === 1 ? 'mais 1 caractere' : `mais ${missing} caracteres`
}

function joinInWords(parts: string[]): string {
  return new Intl.ListFormat('pt-BR', { type: 'conjunction' }).format(parts)
}
