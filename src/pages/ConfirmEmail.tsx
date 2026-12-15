import { type FormEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { describeSendingFailure } from '../accounts/sendingFailure'
import { useSession } from '../accounts/SessionProvider'
import { confirmEmail, type EmailConfirmationDetails, readEmailConfirmation } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { SubmitButton } from '../components/SubmitButton'

type Step =
  | { name: 'opening' }
  // Não deu para perguntar à API se o link vale.
  | { name: 'unreachable'; failure: string }
  | { name: 'asking'; details: EmailConfirmationDetails }
  | { name: 'confirmed'; details: EmailConfirmationDetails }
  | { name: 'gone' }

/**
 * A página do link da mensagem de confirmação. O código vem depois do `#`, que o navegador nunca manda a nenhum
 * servidor, e segue para a API só no corpo do pedido (AD-31).
 */
export function ConfirmEmail() {
  const code = useLocation().hash.slice(1)
  // Outro link aberto na mesma aba começa do zero.
  return (
    <div className="narrow">
      <ConfirmEmailSteps key={code} code={code} />
    </div>
  )
}

function ConfirmEmailSteps({ code }: { code: string }) {
  const { step, failure, isConfirming, title, retry, confirm } = useConfirmEmail(code)
  if (step.name === 'opening') return <p role="status">Abrindo…</p>
  if (step.name === 'gone') return <Gone />
  if (step.name === 'confirmed') return <Confirmed title={title} details={step.details} />
  if (step.name === 'unreachable') return <Unreachable title={title} failure={step.failure} onRetry={retry} />
  return (
    <Asking title={title} details={step.details} failure={failure} isConfirming={isConfirming} onConfirm={confirm} />
  )
}

function useConfirmEmail(code: string) {
  const { refreshSession } = useSession()
  const [step, setStep] = useState<Step>(code ? { name: 'opening' } : { name: 'gone' })
  const [failure, setFailure] = useState<string>()
  const [isConfirming, setIsConfirming] = useState(false)
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const confirming = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)

  // A cada troca de estado, o foco vai ao título, para o leitor de tela anunciar o que mudou.
  useEffect(() => title.current?.focus(), [step.name])

  const open = useCallback(async () => {
    try {
      setStep({ name: 'asking', details: await readEmailConfirmation(code) })
    } catch (error) {
      setStep(stepAfterFailure(error))
    }
  }, [code])

  useEffect(() => {
    if (code) void open()
  }, [code, open])

  function retry() {
    setStep({ name: 'opening' })
    void open()
  }

  async function confirm(event: FormEvent) {
    event.preventDefault()
    if (step.name !== 'asking' || confirming.current) return
    confirming.current = true
    setIsConfirming(true)
    setFailure(undefined)
    try {
      await confirmEmail(code)
      // A sessão diz se a conta aberta neste navegador é a do link, e "Minhas aulas" perde o aviso.
      await refreshSession()
      setStep({ name: 'confirmed', details: step.details })
    } catch (error) {
      const next = stepAfterFailure(error)
      if (next.name === 'gone') setStep(next)
      else setFailure(next.failure)
    } finally {
      confirming.current = false
      setIsConfirming(false)
    }
  }

  return { step, failure, isConfirming, title, retry, confirm }
}

function stepAfterFailure(error: unknown): Extract<Step, { name: 'gone' | 'unreachable' }> {
  if (!(error instanceof ApiFailure)) throw error
  if (error.reason === 'gone') return { name: 'gone' }
  return { name: 'unreachable', failure: describeSendingFailure(error) }
}

type TitleRef = RefObject<HTMLHeadingElement | null>

interface AskingProps {
  title: TitleRef
  details: EmailConfirmationDetails
  failure?: string
  isConfirming: boolean
  onConfirm: (event: FormEvent) => void
}

function Asking({ title, details, failure, isConfirming, onConfirm }: AskingProps) {
  return (
    <>
      <title>Confirme seu e-mail | Jandaira</title>
      <h1 ref={title} tabIndex={-1}>
        Confirme seu e-mail
      </h1>
      <p>Esta conta da Jandaira foi criada com os dados abaixo. São seus?</p>
      <dl className="account-details">
        <div>
          <dt>Nome:</dt> <dd>{details.accountName}</dd>
        </div>
        <div>
          <dt>E-mail:</dt> <dd>{details.accountEmail}</dd>
        </div>
      </dl>
      <form className="form" onSubmit={onConfirm}>
        {/* Vazios até haver aviso: o leitor de tela só anuncia o que muda em uma área que já existe. */}
        <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
        <SubmitButton>Sim, confirmar meu e-mail</SubmitButton>
        <p role="status" className="form-status">
          {isConfirming && 'Confirmando seu e-mail…'}
        </p>
      </form>
      <p>
        <strong>Não foi você que criou a conta?</strong> Feche esta página. O e-mail não será confirmado.
      </p>
    </>
  )
}

function Confirmed({ title, details }: { title: TitleRef; details: EmailConfirmationDetails }) {
  const { session } = useSession()
  // Compara o e-mail, e não o identificador: quem só tem o link não recebe o identificador da conta.
  const isSameAccountOpen = session.status === 'open' && session.accountEmail === details.accountEmail
  return (
    <>
      <title>E-mail confirmado | Jandaira</title>
      <h1 ref={title} tabIndex={-1}>
        E-mail confirmado
      </h1>
      <p>Pronto. Agora você já pode criar aulas.</p>
      {isSameAccountOpen ? (
        <Link className="button" to="/minhas-aulas">
          Ir para Minhas aulas
        </Link>
      ) : (
        <Link className="button" to="/entrar">
          Entrar
        </Link>
      )}
    </>
  )
}

/** Usado, vencido, trocado ou desconhecido: a mesma página, sem dizer qual. */
function Gone() {
  const message = useRef<HTMLParagraphElement>(null)
  // O foco vai à mensagem, e não ao título: ela diz o que fazer (EXPERIENCE.md, Teclado e leitor de tela).
  useEffect(() => message.current?.focus(), [])
  return (
    <>
      <title>Este link não vale mais | Jandaira</title>
      <h1>Este link não vale mais</h1>
      <p ref={message} tabIndex={-1}>
        Se você já confirmou o e-mail, é só entrar. Se ainda não confirmou, entre e toque em "Enviar a mensagem de
        novo".
      </p>
      <Link className="button" to="/entrar">
        Entrar
      </Link>
    </>
  )
}

function Unreachable({ title, failure, onRetry }: { title: TitleRef; failure: string; onRetry: () => void }) {
  return (
    <>
      <title>Confirme seu e-mail | Jandaira</title>
      <h1 ref={title} tabIndex={-1} aria-describedby="falha-ao-abrir">
        Confirme seu e-mail
      </h1>
      <p id="falha-ao-abrir" className="error-text">
        {failure}
      </p>
      <button type="button" className="button" onClick={onRetry}>
        Tentar de novo
      </button>
    </>
  )
}
