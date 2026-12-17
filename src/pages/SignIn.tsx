import { type FormEvent, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, Navigate, useLocation } from 'react-router'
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
import { describeRefusal } from '../accounts/signInRefusal'
import { usePasswordVisibility } from '../accounts/usePasswordVisibility'
import { signIn } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { AccountForm } from '../components/AccountForm'
import { FormField } from '../components/FormField'
import { PasswordField } from '../components/PasswordField'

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
  const { values, errors, refusal, failure, isSending, form, refusalText, change, submit } = useSignIn()
  const password = usePasswordVisibility()
  const { rememberEmail } = useSession()

  function hidePasswordAndSubmit(event: FormEvent) {
    password.hideNow()
    void submit(event)
  }

  const fieldProps = (name: SignInField) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (value: string) => change(name, value),
  })

  return (
    <>
      <AccountForm
        ref={form}
        onSubmit={hidePasswordAndSubmit}
        submitLabel="Entrar"
        sendingLabel="Entrando…"
        isSending={isSending}
        failure={failure}
      >
        <FormField
          {...fieldProps('email')}
          label="Seu e-mail"
          type="email"
          autoComplete="username"
          maxLength={MAXIMUM_EMAIL_LENGTH}
        />
        <PasswordField
          {...fieldProps('password')}
          label="Sua senha"
          autoComplete="current-password"
          describedBy="aviso-da-senha"
          isVisible={password.isVisible}
          onToggleVisibility={password.toggle}
        >
          <p id="aviso-da-senha" className="field-note">
            Outras pessoas usam este aparelho? Não salve a senha no navegador.
          </p>
        </PasswordField>
        {/* Recebe o foco, e o leitor de tela a lê por isso. Em uma região viva, ela seria lida duas vezes. */}
        {refusal && (
          <p ref={refusalText} tabIndex={-1} className="error-text">
            {refusal}
          </p>
        )}
      </AccountForm>
      <p className="follow-up">
        {/* O e-mail vai à outra tela só pela memória da página, nunca pelo endereço. */}
        <Link
          className="button button-secondary"
          to="/esqueci-a-senha"
          onClick={() => rememberEmail(values.email.trim())}
        >
          Esqueci a senha
        </Link>
      </p>
    </>
  )
}

function useSignIn() {
  const { receiveSession, readRememberedEmail, rememberEmail } = useSession()
  const [values, setValues] = useState<SignInValues>(() => ({ email: readRememberedEmail(), password: '' }))
  const [errors, setErrors] = useState<SignInErrors>({})
  const [refusal, setRefusal] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const [isSending, setIsSending] = useState(false)
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const sending = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const refusalText = useRef<HTMLParagraphElement>(null)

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
    const message = describeRefusal(error)
    if (!message) return setFailure(describeSendingFailure(error))
    flushSync(() => setRefusal(message))
    refusalText.current?.focus()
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
    setRefusal(undefined)
    const found = checkSignIn(values)
    const first = findFirstWithError(found)
    if (first) return showErrorsAndFocus(found, first)
    await sendToApi()
  }

  return { values, errors, refusal, failure, isSending, form, refusalText, change, submit }
}
