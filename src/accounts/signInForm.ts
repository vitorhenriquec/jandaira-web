import { checkEmail, emailMessages } from './emailCheck'

/** Na ordem da tela: o foco vai ao primeiro campo com erro. */
const signInFields = ['email', 'password'] as const

export type SignInField = (typeof signInFields)[number]
export type SignInValues = Record<SignInField, string>
export type SignInErrors = Partial<Record<SignInField, string>>

/** A regra da senha não é conferida: uma senha fora dela é só uma senha que não confere. */
export function checkSignIn({ email, password }: SignInValues): SignInErrors {
  return {
    email: emailMessages[checkEmail(email)[0] ?? ''],
    password: password === '' ? 'Escreva sua senha.' : undefined,
  }
}

export function findFirstWithError(errors: SignInErrors): SignInField | undefined {
  return signInFields.find((field) => errors[field])
}
