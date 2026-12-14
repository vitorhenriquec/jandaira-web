import { type FormEvent, type MouseEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Navigate } from 'react-router'
import { useSession } from '../accounts/SessionProvider'
import {
  checkPassword,
  checkPasswordAgain,
  checkSignUp,
  describeRefusal,
  MAXIMUM_EMAIL_LENGTH,
  MAXIMUM_NAME_LENGTH,
  type SignUpErrors,
  type SignUpField,
  type SignUpValues,
  signUpFields,
} from '../accounts/signUpForm'
import { createAccount } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { FormField } from '../components/FormField'
import { PasswordRules } from '../components/PasswordRules'

const OFFLINE_MESSAGE =
  'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
const SERVER_MESSAGE =
  'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'

const emptyForm: SignUpValues = { name: '', email: '', password: '', passwordAgain: '' }

export function CreateAccount() {
  const { session } = useSession()
  if (session.status === 'open') return <Navigate to="/minhas-aulas" replace />
  return (
    <div className="narrow">
      <title>Criar conta | Jandaira</title>
      <h1>Criar conta</h1>
      <SignUpForm />
    </div>
  )
}

function SignUpForm() {
  const { values, errors, failure, isSending, form, change, showError, submit } = useSignUp()

  const fieldProps = (name: SignUpField) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (value: string) => change(name, value),
  })

  return (
    <form ref={form} className="form" noValidate onSubmit={submit}>
      <FormField
        {...fieldProps('name')}
        label="Seu nome"
        help="É o nome que aparece nas aulas que você publicar."
        autoComplete="name"
        maxLength={MAXIMUM_NAME_LENGTH}
      />
      <FormField
        {...fieldProps('email')}
        label="Seu e-mail"
        help="Confira com calma. Não dá para corrigir o e-mail depois."
        type="email"
        autoComplete="email"
        maxLength={MAXIMUM_EMAIL_LENGTH}
      />
      <FormField
        {...fieldProps('password')}
        label="Crie uma senha"
        type="password"
        autoComplete="new-password"
        describedBy="regras-da-senha"
        onBlur={() => values.password && showError('password', checkPassword(values.password))}
      >
        <PasswordRules id="regras-da-senha" />
      </FormField>
      <FormField
        {...fieldProps('passwordAgain')}
        label="Escreva a senha de novo"
        type="password"
        autoComplete="new-password"
        onBlur={() => values.passwordAgain && showError('passwordAgain', checkPasswordAgain(values))}
      />
      <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
      <button type="submit" className="button" onMouseDown={keepFieldFocused}>
        Criar conta
      </button>
      <p role="status" className="form-status">
        {isSending && 'Criando sua conta…'}
      </p>
    </form>
  )
}

/**
 * No clique, o campo perderia o foco, um erro apareceria acima do botão e ele fugiria do ponteiro
 * antes de o clique terminar.
 */
function keepFieldFocused(event: MouseEvent) {
  event.preventDefault()
}

function useSignUp() {
  const { openSession } = useSession()
  const [values, setValues] = useState(emptyForm)
  const [errors, setErrors] = useState<SignUpErrors>({})
  const [failure, setFailure] = useState<string>()
  const [isSending, setIsSending] = useState(false)
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const sending = useRef(false)
  const form = useRef<HTMLFormElement>(null)

  function showError(field: SignUpField, message: string | undefined) {
    setErrors((current) => ({ ...current, [field]: message }))
  }

  function change(field: SignUpField, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    showError(field, undefined)
    if (field === 'password') showError('passwordAgain', undefined)
  }

  function showErrorsAndFocusFirst(found: SignUpErrors) {
    // O erro precisa estar na tela antes do foco, para o leitor de tela lê-lo junto com o campo.
    flushSync(() => setErrors(found))
    const first = signUpFields.find((field) => found[field])
    const input = first && form.current?.elements.namedItem(first)
    if (input instanceof HTMLElement) input.focus()
  }

  function showFailure(error: unknown) {
    if (!(error instanceof ApiFailure)) throw error
    const refusal = describeRefusal(error.fieldErrors, values)
    if (Object.keys(refusal).length > 0) return showErrorsAndFocusFirst(refusal)
    setFailure(error.reason === 'offline' ? OFFLINE_MESSAGE : SERVER_MESSAGE)
  }

  async function sendToApi() {
    sending.current = true
    setIsSending(true)
    try {
      const { name, email, password } = values
      openSession(await createAccount({ name, email, password }))
    } catch (error) {
      showFailure(error)
    } finally {
      sending.current = false
      setIsSending(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending.current) return
    setFailure(undefined)
    const found = checkSignUp(values)
    if (Object.keys(found).length > 0) return showErrorsAndFocusFirst(found)
    setErrors({})
    await sendToApi()
  }

  return { values, errors, failure, isSending, form, change, showError, submit }
}
