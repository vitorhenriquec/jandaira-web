import { type FormEvent, useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import {
  describeConfirmationRequestFailure,
  isAlreadyConfirmed,
  isSessionEnded,
  SENT_AGAIN_MESSAGE,
} from '../accounts/confirmationRequestFailure'
import { signInPath } from '../accounts/returnPath'
import { useSession } from '../accounts/SessionProvider'
import { requestConfirmationEmail } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { SubmitButton } from '../components/SubmitButton'

export function MyLessons() {
  const { session } = useSession()
  const location = useLocation()
  const title = useRef<HTMLHeadingElement>(null)
  // A sessão lida de novo diria "Você saiu"; quem perdeu a sessão vai a "Entrar", que pede para entrar de novo.
  // Só depois da leitura: com a conta ainda aberta na memória, "Entrar" voltaria para cá.
  const [hasSessionEnded, setHasSessionEnded] = useState(false)
  const isSessionGone = hasSessionEnded && session.status !== 'open'
  if (isSessionGone || session.status === 'closed') return <Navigate to={signInPath(location)} replace />
  if (session.status === 'signed-out') return <Navigate to="/voce-saiu" replace />
  // Sem o título: a página da conta não aparece antes de a API dizer que há conta aberta.
  if (session.status === 'loading') return <p role="status">Abrindo…</p>
  // O administrador não escreve nem revisa aulas: a página dele é a Administração.
  if (session.status === 'open' && session.administrator) return <Navigate to="/administracao" replace />
  return (
    <>
      <title>Minhas aulas | Jandaira</title>
      <h1 ref={title} tabIndex={-1}>
        Minhas aulas
      </h1>
      {session.status === 'unavailable' && (
        <p role="alert">Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.</p>
      )}
      {session.status === 'open' && (
        <p>
          Você entrou como <strong>{session.accountName}</strong>.
        </p>
      )}
      {session.status === 'open' && !session.emailConfirmed && (
        <EmailToConfirm
          email={session.accountEmail}
          onAlreadyConfirmed={() => title.current?.focus()}
          onSessionEnded={() => setHasSessionEnded(true)}
        />
      )}
    </>
  )
}

/**
 * Fica até o e-mail ser confirmado, sem meio de fechar. Some sozinho: a sessão é lida de novo a cada página,
 * também depois da confirmação feita em outro aparelho.
 */
interface EmailToConfirmProps {
  email: string
  /** O aviso some com o botão: o foco vai ao título, para não cair no fim da página. */
  onAlreadyConfirmed: () => void
  onSessionEnded: () => void
}

function EmailToConfirm({ email, onAlreadyConfirmed, onSessionEnded }: EmailToConfirmProps) {
  const { isSending, isSent, failure, requestAgain } = useConfirmationRequest(onAlreadyConfirmed, onSessionEnded)
  return (
    <section className="notice" aria-labelledby="falta-confirmar">
      <h2 id="falta-confirmar">Conta criada. Falta confirmar o e-mail.</h2>
      <p>
        Enviamos uma mensagem para <strong className="long-word">{email}</strong>. Abra a mensagem e toque em
        "Confirmar meu e-mail".
      </p>
      <p>Até lá, você pode ler as aulas publicadas, mas não pode criar uma aula.</p>
      <p>O e-mail está errado? Saia e crie outra conta com o e-mail certo.</p>
      {/* O foco fica no botão: o leitor de tela anuncia o resultado pelas duas áreas, que existem desde o início. */}
      <form className="form notice-form" onSubmit={requestAgain}>
        <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
        <SubmitButton>Enviar a mensagem de novo</SubmitButton>
        <p role="status" className="form-status">
          {isSending ? 'Enviando a mensagem…' : isSent && SENT_AGAIN_MESSAGE}
        </p>
      </form>
    </section>
  )
}

/** "Enviar a mensagem de novo": a API conta os pedidos e diz quanto esperar; a tela só repete. */
function useConfirmationRequest(onAlreadyConfirmed: () => void, onSessionEnded: () => void) {
  const { refreshSession } = useSession()
  const [isSending, setIsSending] = useState(false)
  const [isSent, setIsSent] = useState(false)
  const [failure, setFailure] = useState<string>()
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele.
  const sending = useRef(false)

  async function requestAgain(event: FormEvent) {
    event.preventDefault()
    if (sending.current) return
    sending.current = true
    setIsSending(true)
    setIsSent(false)
    setFailure(undefined)
    try {
      await requestConfirmationEmail()
      setIsSent(true)
    } catch (error) {
      await showFailure(error)
    } finally {
      sending.current = false
      setIsSending(false)
    }
  }

  async function showFailure(error: unknown) {
    if (!(error instanceof ApiFailure)) throw error
    if (isSessionEnded(error)) {
      onSessionEnded()
      return refreshSession()
    }
    if (isAlreadyConfirmed(error)) {
      // Confirmado em outro aparelho: a sessão lida de novo tira o aviso.
      await refreshSession()
      return onAlreadyConfirmed()
    }
    setFailure(describeConfirmationRequestFailure(error))
  }

  return { isSending, isSent, failure, requestAgain }
}
