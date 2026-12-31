import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { checkEmail, emailMessages, MAXIMUM_EMAIL_LENGTH } from '../accounts/emailCheck'
import { findPasswordProblems } from '../accounts/passwordRule'
import { checkCode, describeCodeCheck } from '../accounts/resetCode'
import { describeCodeRequestFailure, describeWrongCode } from '../accounts/resetCodeFailure'
import { describeSendingFailure } from '../accounts/sendingFailure'
import { useSession } from '../accounts/SessionProvider'
import {
  checkPasswordAgain,
  describePasswordAgain,
  describeProblems,
  noProblems,
  readRefusal,
} from '../accounts/signUpForm'
import { usePasswordVisibility } from '../accounts/usePasswordVisibility'
import { changePasswordByCode, checkPasswordResetCode, requestPasswordResetCode } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { AccountForm } from '../components/AccountForm'
import { FormField } from '../components/FormField'
import { PasswordField } from '../components/PasswordField'
import { PasswordRules } from '../components/PasswordRules'
import { SubmitButton } from '../components/SubmitButton'

type Step = 'email' | 'code' | 'newPassword' | 'expired' | 'changed'
type TitleRef = RefObject<HTMLHeadingElement | null>

const NEW_CODE_SENT = 'Código novo enviado. Só o mais novo vale.'

/**
 * "Esqueci a senha" (AD-31), numa página só. O e-mail passa de um passo a outro só no estado da página: nunca vai ao
 * endereço, ao histórico nem ao armazenamento do navegador. Recarregar volta ao começo, com o campo vazio.
 */
export function ForgotPassword() {
  const { readRememberedEmail, rememberEmail, checkSessionInAllTabs } = useSession()
  // O e-mail que veio de "Entrar" serve uma vez só.
  const [email, setEmail] = useState(readRememberedEmail)
  useEffect(() => rememberEmail(''), [rememberEmail])
  const [step, setStep] = useState<Step>('email')
  const [isNewCodeSent, setIsNewCodeSent] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)

  // A cada passo, o foco vai ao título, para o leitor de tela anunciar o que mudou.
  useEffect(() => title.current?.focus(), [step])

  function openCode(newCodeSent: boolean) {
    setIsNewCodeSent(newCodeSent)
    setStep('code')
  }

  function finish() {
    setStep('changed')
    // A troca fechou a conta em todos os aparelhos, e esta aba pode nem saber que havia uma aberta.
    void checkSessionInAllTabs()
  }

  return (
    <div className="narrow">
      {step === 'email' && (
        <EmailStep title={title} email={email} onEmailChange={setEmail} onCodeAsked={openCode} />
      )}
      {step === 'code' && (
        <CodeStep
          title={title}
          email={email.trim()}
          isNewCodeSent={isNewCodeSent}
          onChecked={() => setStep('newPassword')}
          onOtherEmail={() => setStep('email')}
        />
      )}
      {step === 'newPassword' && (
        <NewPasswordStep title={title} onChanged={finish} onExpired={() => setStep('expired')} />
      )}
      {step === 'expired' && <ExpiredStep email={email.trim()} onCodeSent={() => openCode(true)} />}
      {step === 'changed' && <ChangedStep title={title} email={email.trim()} />}
    </div>
  )
}

/** Guarda contra dois toques rápidos: o estado só muda no próximo desenho da tela. */
function useSending() {
  const [isSending, setIsSending] = useState(false)
  const sending = useRef(false)

  async function run(action: () => Promise<void>) {
    if (sending.current) return
    sending.current = true
    setIsSending(true)
    try {
      await action()
    } finally {
      sending.current = false
      setIsSending(false)
    }
  }

  return { isSending, run }
}

/** Leva o foco ao campo depois de o erro estar na tela, para o leitor de tela lê-lo junto com o campo. */
function showErrorAndFocus(form: RefObject<HTMLFormElement | null>, field: string, show: () => void) {
  flushSync(show)
  const input = form.current?.elements.namedItem(field)
  if (input instanceof HTMLElement) input.focus()
}

interface EmailStepProps {
  title: TitleRef
  email: string
  onEmailChange: (email: string) => void
  onCodeAsked: (newCodeSent: boolean) => void
}

function EmailStep({ title, email, onEmailChange, onCodeAsked }: EmailStepProps) {
  const [error, setError] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const { isSending, run } = useSending()
  const form = useRef<HTMLFormElement>(null)

  function change(value: string) {
    onEmailChange(value)
    setError(undefined)
  }

  /** Sem a API: o e-mail vazio ou incompleto tem os textos do cadastro. */
  function isEmailWritten(): boolean {
    const message = emailMessages[checkEmail(email)[0] ?? '']
    if (message) showErrorAndFocus(form, 'email', () => setError(message))
    return !message
  }

  function showFailure(failed: unknown) {
    if (!(failed instanceof ApiFailure)) throw failed
    const message = describeProblems({ ...noProblems, email: readRefusal(failed.fieldErrors).email }, false).email
    if (failed.reason === 'refused' && message) return showErrorAndFocus(form, 'email', () => setError(message))
    setFailure(describeCodeRequestFailure(failed))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (isSending) return
    setFailure(undefined)
    if (!isEmailWritten()) return
    await run(async () => {
      try {
        await requestPasswordResetCode(email.trim())
        onCodeAsked(false)
      } catch (failed) {
        showFailure(failed)
      }
    })
  }

  // Quem fechou a página enquanto abria o e-mail volta direto ao código, sem pedir outro.
  function openCode() {
    setFailure(undefined)
    if (isEmailWritten()) onCodeAsked(false)
  }

  return (
    <>
      <title>Esqueci a senha | Jandaira</title>
      <h1 ref={title} tabIndex={-1}>
        Esqueci a senha
      </h1>
      <p>Escreva o e-mail da sua conta. Vamos enviar um código de 6 números para você criar outra senha.</p>
      <form ref={form} className="form" noValidate onSubmit={submit}>
        <FormField
          name="email"
          label="Seu e-mail"
          type="email"
          autoComplete="username"
          maxLength={MAXIMUM_EMAIL_LENGTH}
          value={email}
          error={error}
          onChange={change}
        />
        {/* Vazia até haver aviso: o leitor de tela só anuncia o que muda em uma área que já existe. */}
        <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
        <SubmitButton isWaiting={isSending}>Enviar o código</SubmitButton>
      </form>
      <p className="follow-up">
        <button type="button" className="button button-secondary" onClick={openCode}>
          Já tenho um código
        </button>
      </p>
    </>
  )
}

interface CodeStepProps {
  title: TitleRef
  email: string
  isNewCodeSent: boolean
  onChecked: () => void
  onOtherEmail: () => void
}

function CodeStep({ title, email, isNewCodeSent, onChecked, onOtherEmail }: CodeStepProps) {
  const { code, error, isGone, failure, isSending, form, goneMessage, change, submit, forgetGone } = useCodeCheck(
    email,
    onChecked,
  )
  return (
    <>
      <title>Digite o código | Jandaira</title>
      <h1 ref={title} tabIndex={-1}>
        Digite o código
      </h1>
      <p>
        Se existe uma conta com <strong className="long-word">{email}</strong>, o código chega em poucos minutos. Ele
        vale por 15 minutos.
      </p>
      <form ref={form} className="form" noValidate onSubmit={submit}>
        <FormField
          name="code"
          label="Código"
          help='Está na mensagem "Código para trocar sua senha". Não feche esta página.'
          autoComplete="one-time-code"
          inputMode="numeric"
          value={code}
          error={error}
          onChange={change}
        />
        {/* Recebe o foco, e o leitor de tela a lê por isso. Em uma região viva, ela seria lida duas vezes. */}
        {isGone && (
          <p ref={goneMessage} tabIndex={-1} className="error-text">
            <strong>Código inválido.</strong> Toque em "Enviar outro código" e use o número da mensagem mais nova.
          </p>
        )}
        <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
        <SubmitButton isWaiting={isSending}>Continuar</SubmitButton>
      </form>
      <MessageNotArrived
        email={email}
        isNewCodeSent={isNewCodeSent}
        onNewCodeSent={forgetGone}
        onOtherEmail={onOtherEmail}
      />
    </>
  )
}

function useCodeCheck(email: string, onChecked: () => void) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [isGone, setIsGone] = useState(false)
  const [failure, setFailure] = useState<string>()
  const { isSending, run } = useSending()
  const form = useRef<HTMLFormElement>(null)
  const goneMessage = useRef<HTMLParagraphElement>(null)

  function change(value: string) {
    setCode(value)
    setError(undefined)
  }

  function showError(message: string) {
    showErrorAndFocus(form, 'code', () => setError(message))
  }

  function showFailure(failed: unknown) {
    if (!(failed instanceof ApiFailure)) throw failed
    if (failed.reason === 'refused') return showError(describeWrongCode(failed))
    if (failed.reason !== 'gone') return setFailure(describeSendingFailure(failed))
    flushSync(() => {
      setIsGone(true)
      // O erro anterior ainda diria quantas tentativas restam, e não resta nenhuma.
      setError(undefined)
    })
    goneMessage.current?.focus()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (isSending) return
    setFailure(undefined)
    setIsGone(false)
    const check = checkCode(code)
    // Incompleto ou comprido não vai à API: não gasta tentativa.
    if (check.status !== 'ok') return showError(describeCodeCheck(check) ?? '')
    await run(async () => {
      try {
        await checkPasswordResetCode({ email, code: check.code })
        onChecked()
      } catch (failed) {
        showFailure(failed)
      }
    })
  }

  function forgetGone() {
    setIsGone(false)
    setError(undefined)
  }

  return { code, error, isGone, failure, isSending, form, goneMessage, change, submit, forgetGone }
}

interface MessageNotArrivedProps {
  email: string
  isNewCodeSent: boolean
  onNewCodeSent: () => void
  onOtherEmail: () => void
}

/** Fica sempre à vista na tela do código. */
function MessageNotArrived({ email, isNewCodeSent, onNewCodeSent, onOtherEmail }: MessageNotArrivedProps) {
  const { isSending, isSent, failure, sendAnother } = useAnotherCode(email, isNewCodeSent, onNewCodeSent)
  return (
    <div className="notice">
      <p>
        <strong>A mensagem não chegou?</strong> Olhe a caixa de spam. Confira também se o e-mail acima é o da sua
        conta.
      </p>
      <div className="notice-buttons">
        <button
          type="button"
          className="button button-secondary"
          aria-disabled={isSending || undefined}
          onClick={sendAnother}
        >
          Enviar outro código
        </button>
        <button type="button" className="button button-secondary" onClick={onOtherEmail}>
          Usar outro e-mail
        </button>
      </div>
      {/* As mensagens vêm depois dos botões, que assim não mudam de lugar. O foco fica no botão: o leitor de tela
          anuncia o resultado por estas áreas, que existem desde o início. */}
      <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
      <p role="status" className="form-status">
        {isSent && NEW_CODE_SENT}
      </p>
    </div>
  )
}

function useAnotherCode(email: string, isAlreadySent: boolean, onSent: () => void) {
  const [isSent, setIsSent] = useState(isAlreadySent)
  const [failure, setFailure] = useState<string>()
  const { isSending, run } = useSending()

  async function sendAnother() {
    if (isSending) return
    setIsSent(false)
    setFailure(undefined)
    await run(async () => {
      try {
        await requestPasswordResetCode(email)
        setIsSent(true)
        onSent()
      } catch (failed) {
        if (!(failed instanceof ApiFailure)) throw failed
        setFailure(describeCodeRequestFailure(failed))
      }
    })
  }

  return { isSending, isSent, failure, sendAnother }
}

interface NewPasswordStepProps {
  title: TitleRef
  onChanged: () => void
  onExpired: () => void
}

/** A mesma regra, a mesma caixa das regras, o mesmo olho e a mesma segunda digitação do cadastro. */
function NewPasswordStep({ title, onChanged, onExpired }: NewPasswordStepProps) {
  const { values, problems, failure, isSending, form, change, showProblems, submit } = useNewPassword(
    onChanged,
    onExpired,
  )
  const password = usePasswordVisibility()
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

  return (
    <>
      <title>Crie outra senha | Jandaira</title>
      <h1 ref={title} tabIndex={-1}>
        Crie outra senha
      </h1>
      <p>O código está certo. Agora escolha a senha nova.</p>
      <AccountForm
        ref={form}
        onSubmit={hidePasswordAndSubmit}
        submitLabel="Trocar a senha"
        sendingLabel="Trocando sua senha…"
        isSending={isSending}
        failure={failure}
      >
        <PasswordField
          name="password"
          label="Crie uma senha"
          autoComplete="new-password"
          describedBy="regras-da-senha"
          value={values.password}
          isInvalid={problems.password.length > 0}
          onChange={(value) => change('password', value)}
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
          name="passwordAgain"
          label="Escreva a senha de novo"
          autoComplete="new-password"
          value={values.passwordAgain}
          error={describePasswordAgain(problems.passwordAgain, password.isVisible)}
          onChange={(value) => change('passwordAgain', value)}
          onBlur={() => values.passwordAgain && showProblems('passwordAgain', checkPasswordAgain(values))}
          isVisible={password.isVisible}
        />
      </AccountForm>
    </>
  )
}

type NewPasswordField = 'password' | 'passwordAgain'

function useNewPassword(onChanged: () => void, onExpired: () => void) {
  const [values, setValues] = useState({ password: '', passwordAgain: '' })
  const [problems, setProblems] = useState({ password: [] as string[], passwordAgain: [] as string[] })
  const [failure, setFailure] = useState<string>()
  const { isSending, run } = useSending()
  const form = useRef<HTMLFormElement>(null)

  function showProblems(field: NewPasswordField, found: string[]) {
    setProblems((current) => ({ ...current, [field]: found }))
  }

  function change(field: NewPasswordField, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    showProblems(field, [])
    if (field === 'password') showProblems('passwordAgain', [])
  }

  function showAllAndFocusFirst(found: typeof problems) {
    const first = found.password.length > 0 ? 'password' : 'passwordAgain'
    showErrorAndFocus(form, first, () => setProblems(found))
  }

  function showFailure(failed: unknown) {
    if (!(failed instanceof ApiFailure)) throw failed
    if (failed.reason === 'gone') return onExpired()
    const refused = readRefusal(failed.fieldErrors).password
    // A permissão continua: a pessoa só corrige a senha.
    if (failed.reason === 'refused' && refused.length > 0) {
      return showAllAndFocusFirst({ password: refused, passwordAgain: [] })
    }
    setFailure(describeSendingFailure(failed))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (isSending) return
    setFailure(undefined)
    const found = { password: findPasswordProblems(values.password), passwordAgain: checkPasswordAgain(values) }
    if (found.password.length > 0 || found.passwordAgain.length > 0) return showAllAndFocusFirst(found)
    await run(async () => {
      try {
        await changePasswordByCode(values.password)
        onChanged()
      } catch (failed) {
        showFailure(failed)
      }
    })
  }

  return { values, problems, failure, isSending, form, change, showProblems, submit }
}

/** Passaram 15 minutos desde o código certo: a senha não mudou, e a pessoa pede outro código. */
function ExpiredStep({ email, onCodeSent }: { email: string; onCodeSent: () => void }) {
  const message = useRef<HTMLParagraphElement>(null)
  const { isSending, failure, sendAnother } = useAnotherCode(email, false, onCodeSent)
  // O foco vai à mensagem, e não ao título: ela diz o que fazer.
  useEffect(() => message.current?.focus(), [])
  return (
    <>
      <title>Crie outra senha | Jandaira</title>
      <h1>Crie outra senha</h1>
      <p ref={message} tabIndex={-1}>
        Passaram 15 minutos desde que você usou o código. Peça outro para trocar a senha.
      </p>
      <div className="notice-actions">
        <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
        <button type="button" className="button" aria-disabled={isSending || undefined} onClick={sendAnother}>
          Enviar outro código
        </button>
      </div>
    </>
  )
}

function ChangedStep({ title, email }: { title: TitleRef; email: string }) {
  const { rememberEmail } = useSession()
  const navigate = useNavigate()

  // O e-mail vai a "Entrar" só pela memória da página, nunca pelo endereço.
  function openSignIn() {
    rememberEmail(email)
    navigate('/entrar')
  }

  return (
    <>
      <title>Senha trocada | Jandaira</title>
      <h1 ref={title} tabIndex={-1}>
        Senha trocada
      </h1>
      <p>Entre com a senha nova. Por segurança, sua conta foi fechada em todos os aparelhos.</p>
      <button type="button" className="button" onClick={openSignIn}>
        Entrar
      </button>
    </>
  )
}
