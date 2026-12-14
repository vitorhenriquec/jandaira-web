import { type FormEvent, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Navigate, useLocation } from 'react-router'
import { MAXIMUM_EMAIL_LENGTH } from '../accounts/emailCheck'
import { readReturnPath } from '../accounts/returnPath'
import { describeSendingFailure } from '../accounts/sendingFailure'
import { useSession } from '../accounts/SessionProvider'
import {
  checkSignIn,
  findFirstWithError,
  type SignInErrors,
  type SignInField,
  type SignInValues,
} from '../accounts/signInForm'
import { signIn } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { FormField } from '../components/FormField'
import { PasswordVisibilityButton } from '../components/PasswordVisibilityButton'
import { SubmitButton } from '../components/SubmitButton'

const REFUSED_MESSAGE =
  'O e-mail ou a senha não confere. Toque em Mostrar a senha, o botão do olho, e confira. Letra maiúscula e minúscula fazem diferença.'

export function SignIn() {
  const { session, forgetCount } = useSession()
  const { search } = useLocation()
  const returnPath = readReturnPath(search, window.location.origin)
  if (session.status === 'open') return <Navigate to={returnPath ?? '/minhas-aulas'} replace />
  return (
    <div className="narrow">
      <title>Entrar | Jandaira</title>
      {/* O foco vai ao título: com a ligação, o leitor de tela lê também por que a pessoa veio parar aqui. */}
      <h1 aria-describedby={returnPath && 'motivo-de-entrar'}>Entrar</h1>
      {returnPath && <p id="motivo-de-entrar">Entre de novo para continuar.</p>}
      {/* Outra chave, outro formulário: o que estava escrito some junto com a conta. */}
      <SignInForm key={forgetCount} />
    </div>
  )
}

function SignInForm() {
  const { values, errors, isRefused, failure, isSending, form, refusal, change, submit } = useSignIn()
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)

  // Um campo com a senha à mostra é texto comum, e o navegador poderia guardá-lo no aparelho.
  function hidePasswordAndSubmit(event: FormEvent) {
    // Sem flushSync, o envio começaria antes de o campo mudar na tela.
    flushSync(() => setIsPasswordVisible(false))
    void submit(event)
  }

  const fieldProps = (name: SignInField) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (value: string) => change(name, value),
  })

  return (
    <form ref={form} className="form" noValidate onSubmit={hidePasswordAndSubmit}>
      <p className="form-note">Preencha todos os campos.</p>
      <FormField
        {...fieldProps('email')}
        label="Seu e-mail"
        type="email"
        autoComplete="username"
        maxLength={MAXIMUM_EMAIL_LENGTH}
      />
      <FormField
        {...fieldProps('password')}
        label="Sua senha"
        type={isPasswordVisible ? 'text' : 'password'}
        autoComplete="current-password"
        describedBy="aviso-da-senha"
        action={
          <PasswordVisibilityButton
            isVisible={isPasswordVisible}
            onToggle={() => setIsPasswordVisible(!isPasswordVisible)}
          />
        }
      >
        <p id="aviso-da-senha" className="field-note">
          Outras pessoas usam este aparelho? Não salve a senha no navegador.
        </p>
      </FormField>
      {/* Recebe o foco, e o leitor de tela a lê por isso. Em uma região viva, ela seria lida duas vezes. */}
      {isRefused && (
        <p ref={refusal} tabIndex={-1} className="error-text">
          {REFUSED_MESSAGE}
        </p>
      )}
      <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
      <SubmitButton>Entrar</SubmitButton>
      <p role="status" className="form-status">
        {isSending && 'Entrando…'}
      </p>
    </form>
  )
}

function useSignIn() {
  const { receiveSession, readRememberedEmail, rememberEmail } = useSession()
  const [values, setValues] = useState<SignInValues>(() => ({ email: readRememberedEmail(), password: '' }))
  const [errors, setErrors] = useState<SignInErrors>({})
  const [isRefused, setIsRefused] = useState(false)
  const [failure, setFailure] = useState<string>()
  const [isSending, setIsSending] = useState(false)
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const sending = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const refusal = useRef<HTMLParagraphElement>(null)

  // O e-mail que veio de "Criar conta" serve uma vez só.
  useEffect(() => rememberEmail(''), [rememberEmail])

  function change(field: SignInField, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  function showErrorsAndFocus(found: SignInErrors, first: SignInField) {
    // O erro precisa estar na tela antes do foco, para o leitor de tela lê-lo junto com o campo.
    flushSync(() => setErrors(found))
    const input = form.current?.elements.namedItem(first)
    if (input instanceof HTMLElement) input.focus()
  }

  function showFailure(error: unknown) {
    if (!(error instanceof ApiFailure)) throw error
    if (error.reason !== 'refused') return setFailure(describeSendingFailure(error))
    flushSync(() => setIsRefused(true))
    refusal.current?.focus()
  }

  async function sendToApi() {
    sending.current = true
    setIsSending(true)
    try {
      const session = await signIn(values)
      await receiveSession(session, form.current !== null)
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
    setIsRefused(false)
    const found = checkSignIn(values)
    const first = findFirstWithError(found)
    if (first) return showErrorsAndFocus(found, first)
    await sendToApi()
  }

  return { values, errors, isRefused, failure, isSending, form, refusal, change, submit }
}
