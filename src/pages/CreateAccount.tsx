import { type FormEvent, type MouseEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Navigate } from 'react-router'
import { findPasswordProblems } from '../accounts/passwordRule'
import { useSession } from '../accounts/SessionProvider'
import {
  checkPasswordAgain,
  checkSignUp,
  describeProblems,
  findFirstWithProblem,
  MAXIMUM_EMAIL_LENGTH,
  MAXIMUM_NAME_LENGTH,
  noProblems,
  readRefusal,
  type SignUpField,
  type SignUpProblems,
  type SignUpValues,
} from '../accounts/signUpForm'
import { createAccount } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { FormField } from '../components/FormField'
import { PasswordRules } from '../components/PasswordRules'
import { PasswordVisibilityButton } from '../components/PasswordVisibilityButton'

const OFFLINE_MESSAGE =
  'Sem internet, não dá para continuar. O que você escreveu está aqui. Tente de novo quando a internet voltar.'
const SERVER_MESSAGE =
  'Não conseguimos falar com a Jandaira. O que você escreveu está aqui. Tente de novo em alguns minutos.'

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
  const { values, problems, failure, isSending, form, change, showProblems, submit } = useSignUp()
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const errors = describeProblems(problems, isPasswordVisible)
  // O que só a API recusou também aparece nas regras.
  const passwordProblems = problems.password.length > 0 ? problems.password : findPasswordProblems(values.password)
  const passwordType = isPasswordVisible ? 'text' : 'password'

  // Um campo com a senha à mostra é texto comum, e o navegador poderia guardá-lo no aparelho.
  function hidePasswordAndSubmit(event: FormEvent) {
    // Sem flushSync, o envio começaria antes de o campo mudar na tela.
    flushSync(() => setIsPasswordVisible(false))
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
    <form ref={form} className="form" noValidate onSubmit={hidePasswordAndSubmit}>
      <p className="form-note">Preencha todos os campos.</p>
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
        type={passwordType}
        autoComplete="new-password"
        describedBy="regras-da-senha"
        isInvalid={problems.password.length > 0}
        onBlur={checkPasswordOnLeave}
        action={
          <PasswordVisibilityButton
            isVisible={isPasswordVisible}
            onToggle={() => setIsPasswordVisible(!isPasswordVisible)}
          />
        }
      >
        <PasswordRules
          id="regras-da-senha"
          password={values.password}
          problems={passwordProblems}
          isPasswordVisible={isPasswordVisible}
        />
      </FormField>
      <FormField
        {...fieldProps('passwordAgain')}
        label="Escreva a senha de novo"
        type={passwordType}
        autoComplete="new-password"
        onBlur={() => values.passwordAgain && showProblems('passwordAgain', checkPasswordAgain(values))}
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
  const { openSession, refreshSession } = useSession()
  const [values, setValues] = useState(emptyForm)
  const [problems, setProblems] = useState(noProblems)
  const [failure, setFailure] = useState<string>()
  const [isSending, setIsSending] = useState(false)
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const sending = useRef(false)
  const form = useRef<HTMLFormElement>(null)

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
    const refusal = readRefusal(error.fieldErrors)
    const first = findFirstWithProblem(refusal)
    if (first) return showAllAndFocusFirst(refusal, first)
    setFailure(error.reason === 'offline' ? OFFLINE_MESSAGE : SERVER_MESSAGE)
  }

  async function sendToApi() {
    sending.current = true
    setIsSending(true)
    try {
      const { name, email, password } = values
      const session = await createAccount({ name, email, password })
      // Se o formulário sumiu durante o envio, a pessoa pode já ter saído em outra aba: só a API sabe.
      if (form.current) openSession(session)
      else await refreshSession()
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
    const first = findFirstWithProblem(found)
    if (first) return showAllAndFocusFirst(found, first)
    setProblems(noProblems)
    await sendToApi()
  }

  return { values, problems, failure, isSending, form, change, showProblems, submit }
}
