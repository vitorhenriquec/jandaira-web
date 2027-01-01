import { type FormEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Navigate, useNavigate } from 'react-router'
import { MAXIMUM_EMAIL_LENGTH } from '../accounts/emailCheck'
import { findPasswordProblems } from '../accounts/passwordRule'
import { describeSendingFailure } from '../accounts/sendingFailure'
import { useSession } from '../accounts/SessionProvider'
import {
  checkPasswordAgain,
  checkSignUp,
  describeProblems,
  findFirstWithProblem,
  MAXIMUM_NAME_LENGTH,
  noProblems,
  readRefusal,
  type SignUpField,
  type SignUpProblems,
  type SignUpValues,
} from '../accounts/signUpForm'
import { describeSignUpRefusal } from '../accounts/signUpRefusal'
import { usePasswordVisibility } from '../accounts/usePasswordVisibility'
import { createAccount } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { AccountForm } from '../components/AccountForm'
import { FormField } from '../components/FormField'
import { PasswordField } from '../components/PasswordField'
import { PasswordRules } from '../components/PasswordRules'

const emptyForm: SignUpValues = { name: '', email: '', password: '', passwordAgain: '' }

export function CreateAccount() {
  const { session, forgetCount } = useSession()
  if (session.status === 'open') return <Navigate to="/minhas-aulas" replace />
  return (
    <div className="narrow">
      <title>Criar conta | Jandaira</title>
      <h1>Criar conta</h1>
      {/* Outra chave, outro formulário: o que estava escrito some junto com a conta. */}
      <SignUpForm key={forgetCount} />
    </div>
  )
}

function SignUpForm() {
  const { values, problems, refusal, failure, isSending, form, refusalText, change, showProblems, submit } = useSignUp()
  const password = usePasswordVisibility()
  const errors = describeProblems(problems, password.isVisible)
  // O que só a API recusou também aparece nas regras.
  const passwordProblems = problems.password.length > 0 ? problems.password : findPasswordProblems(values.password)

  function hidePasswordAndSubmit(event: FormEvent) {
    password.hideNow()
    void submit(event)
  }

  function checkPasswordOnLeave() {
    // Conferir de novo apagaria o que só a API recusou.
    if (values.password === '' || problems.password.length > 0) return
    showProblems('password', findPasswordProblems(values.password))
  }

  const fieldProps = (name: SignUpField) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (value: string) => change(name, value),
  })

  return (
    <AccountForm
      ref={form}
      onSubmit={hidePasswordAndSubmit}
      submitLabel="Criar conta"
      sendingLabel="Criando sua conta…"
      isSending={isSending}
      failure={failure}
    >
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
      >
        {problems.email.includes('ALREADY_USED') && <SignInWithEmailButton email={values.email} />}
      </FormField>
      <PasswordField
        {...fieldProps('password')}
        label="Crie uma senha"
        autoComplete="new-password"
        describedBy="regras-da-senha"
        isInvalid={problems.password.length > 0}
        onBlur={checkPasswordOnLeave}
        isVisible={password.isVisible}
        onToggleVisibility={password.toggle}
      >
        <PasswordRules
          id="regras-da-senha"
          password={values.password}
          problems={passwordProblems}
          isPasswordVisible={password.isVisible}
        />
      </PasswordField>
      <PasswordField
        {...fieldProps('passwordAgain')}
        label="Escreva a senha de novo"
        autoComplete="new-password"
        isVisible={password.isVisible}
        onBlur={() => values.passwordAgain && showProblems('passwordAgain', checkPasswordAgain(values))}
      />
      {/* Recebe o foco, e o leitor de tela a lê por isso. Em uma região viva, ela seria lida duas vezes. */}
      {refusal && (
        <p ref={refusalText} tabIndex={-1} className="error-text">
          {refusal}
        </p>
      )}
    </AccountForm>
  )
}

function SignInWithEmailButton({ email }: { email: string }) {
  const { rememberEmail } = useSession()
  const navigate = useNavigate()

  function openSignIn() {
    rememberEmail(email.trim())
    navigate('/entrar')
  }

  return (
    <button type="button" className="button button-secondary field-follow-up" onClick={openSignIn}>
      Entrar com este e-mail
    </button>
  )
}

function useSignUp() {
  const { enterAccount } = useSession()
  const [values, setValues] = useState(emptyForm)
  const [problems, setProblems] = useState(noProblems)
  const [refusal, setRefusal] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const [isSending, setIsSending] = useState(false)
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const sending = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const refusalText = useRef<HTMLParagraphElement>(null)

  function showProblems(field: SignUpField, found: string[]) {
    setProblems((current) => ({ ...current, [field]: found }))
  }

  function change(field: SignUpField, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    showProblems(field, [])
    if (field === 'password') showProblems('passwordAgain', [])
  }

  function showAllAndFocusFirst(found: SignUpProblems, first: SignUpField) {
    // O erro precisa estar na tela antes do foco, para o leitor de tela lê-lo junto com o campo.
    flushSync(() => setProblems(found))
    const input = form.current?.elements.namedItem(first)
    if (input instanceof HTMLElement) input.focus()
  }

  function showFailure(error: unknown) {
    if (!(error instanceof ApiFailure)) throw error
    const refused = readRefusal(error.fieldErrors)
    const first = findFirstWithProblem(refused)
    if (first) return showAllAndFocusFirst(refused, first)
    const message = describeSignUpRefusal(error)
    if (!message) return setFailure(describeSendingFailure(error))
    flushSync(() => setRefusal(message))
    refusalText.current?.focus()
  }

  async function sendToApi() {
    sending.current = true
    setIsSending(true)
    try {
      const { name, email, password } = values
      await enterAccount(() => createAccount({ name, email, password }), () => form.current !== null)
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
    const found = checkSignUp(values)
    const first = findFirstWithProblem(found)
    if (first) return showAllAndFocusFirst(found, first)
    setProblems(noProblems)
    await sendToApi()
  }

  return { values, problems, refusal, failure, isSending, form, refusalText, change, showProblems, submit }
}
