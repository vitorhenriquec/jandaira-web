import type { FieldError } from '../api/client'
import { describePasswordProblems, findPasswordProblems } from './passwordRule'

/** Na ordem da tela: o foco vai ao primeiro campo com erro. */
export const signUpFields = ['name', 'email', 'password', 'passwordAgain'] as const

export type SignUpField = (typeof signUpFields)[number]
export type SignUpValues = Record<SignUpField, string>
export type SignUpErrors = Partial<Record<SignUpField, string>>

export const MAXIMUM_NAME_LENGTH = 120
export const MAXIMUM_EMAIL_LENGTH = 254

const UNSTORABLE_CHARACTER = 'Há um caractere que não podemos guardar. Apague e escreva de novo.'

const nameMessages: Record<string, string> = {
  REQUIRED: 'Escreva seu nome.',
  TOO_LONG: `O nome está longo demais. Use até ${MAXIMUM_NAME_LENGTH} caracteres.`,
  INVALID_CHARACTER: UNSTORABLE_CHARACTER,
}

const emailMessages: Record<string, string> = {
  REQUIRED: 'Escreva seu e-mail.',
  INCOMPLETE: 'O e-mail está incompleto. Escreva como neste exemplo: nome@exemplo.com',
  TOO_LONG: `O e-mail está longo demais. Use até ${MAXIMUM_EMAIL_LENGTH} caracteres.`,
  INVALID_CHARACTER: UNSTORABLE_CHARACTER,
  ALREADY_USED: 'Já existe uma conta com este e-mail.',
}

/** Confere tudo o que dá para saber sem a API. */
export function checkSignUp(values: SignUpValues): SignUpErrors {
  return withoutEmpty({
    name: values.name.trim() === '' ? nameMessages.REQUIRED : undefined,
    email: checkEmail(values.email.trim()),
    password: checkPassword(values.password),
    passwordAgain: checkPasswordAgain(values),
  })
}

export function checkPassword(password: string): string | undefined {
  const problems = findPasswordProblems(password)
  return problems.length > 0 ? describePasswordProblems(problems, password) : undefined
}

export function checkPasswordAgain({ password, passwordAgain }: SignUpValues): string | undefined {
  if (passwordAgain === '') return 'Escreva a senha de novo.'
  const isSame = passwordAgain.normalize('NFC') === password.normalize('NFC')
  return isSame ? undefined : 'As duas senhas não são iguais.'
}

/** Transforma os códigos da API em frases. Código desconhecido fica de fora. */
export function describeRefusal(errors: FieldError[], values: SignUpValues): SignUpErrors {
  const codesOf = (field: SignUpField) => errors.filter((error) => error.field === field).map(({ code }) => code)
  return withoutEmpty({
    name: nameMessages[codesOf('name')[0] ?? ''],
    email: emailMessages[codesOf('email')[0] ?? ''],
    password: describePasswordProblems(codesOf('password'), values.password),
  })
}

function checkEmail(email: string): string | undefined {
  if (email === '') return emailMessages.REQUIRED
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : emailMessages.INCOMPLETE
}

function withoutEmpty(errors: SignUpErrors): SignUpErrors {
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message))
}
