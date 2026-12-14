import type { FieldError } from '../api/client'
import { describePasswordProblems, findPasswordProblems, isPasswordProblem } from './passwordRule'

/** Na ordem da tela: o foco vai ao primeiro campo com erro. */
const signUpFields = ['name', 'email', 'password', 'passwordAgain'] as const

export type SignUpField = (typeof signUpFields)[number]
export type SignUpValues = Record<SignUpField, string>
/** Guarda o motivo, e não a frase: a frase muda quando a pessoa mostra ou esconde a senha. */
export type SignUpProblems = Record<SignUpField, string[]>
export type SignUpErrors = Partial<Record<SignUpField, string>>

export const noProblems: SignUpProblems = { name: [], email: [], password: [], passwordAgain: [] }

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
export function checkSignUp(values: SignUpValues): SignUpProblems {
  return {
    name: values.name.trim() === '' ? ['REQUIRED'] : [],
    email: checkEmail(values.email.trim()),
    password: findPasswordProblems(values.password),
    passwordAgain: checkPasswordAgain(values),
  }
}

export function checkPasswordAgain({ password, passwordAgain }: SignUpValues): string[] {
  if (passwordAgain === '') return ['REQUIRED']
  return passwordAgain.normalize('NFC') === password.normalize('NFC') ? [] : ['DIFFERENT']
}

/** Separa por campo os códigos da API. Código desconhecido fica de fora. */
export function readRefusal(errors: FieldError[]): SignUpProblems {
  const codesOf = (field: SignUpField) => errors.filter((error) => error.field === field).map(({ code }) => code)
  return {
    ...noProblems,
    name: codesOf('name').filter((code) => Object.hasOwn(nameMessages, code)),
    email: codesOf('email').filter((code) => Object.hasOwn(emailMessages, code)),
    password: codesOf('password').filter(isPasswordProblem),
  }
}

export function findFirstWithProblem(problems: SignUpProblems): SignUpField | undefined {
  return signUpFields.find((field) => problems[field].length > 0)
}

export function describeProblems(
  problems: SignUpProblems,
  password: string,
  isPasswordVisible: boolean,
): SignUpErrors {
  return {
    name: nameMessages[problems.name[0] ?? ''],
    email: emailMessages[problems.email[0] ?? ''],
    password: describePasswordProblems(problems.password, password, isPasswordVisible) || undefined,
    passwordAgain: describePasswordAgain(problems.passwordAgain, isPasswordVisible),
  }
}

function describePasswordAgain(problems: string[], isPasswordVisible: boolean): string | undefined {
  if (problems.length === 0) return undefined
  if (problems.includes('REQUIRED')) return 'Escreva a senha de novo.'
  const sentence = 'As duas senhas não são iguais.'
  return isPasswordVisible ? sentence : `${sentence} Toque em "Mostrar" para comparar.`
}

function checkEmail(email: string): string[] {
  if (email === '') return ['REQUIRED']
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? [] : ['INCOMPLETE']
}
