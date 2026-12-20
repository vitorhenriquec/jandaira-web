import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { isSessionEnded } from '../accounts/confirmationRequestFailure'
import { signInPath } from '../accounts/returnPath'
import { useSession } from '../accounts/SessionProvider'
import type { SessionState } from '../accounts/sessionState'
import { ApiFailure } from '../api/client'
import { NotFound } from '../pages/NotFound'

/** Confere a sessão quando a API recusa um pedido da página. Termina quando a resposta já vale na tela. */
export type CheckRefusal = (failure: unknown) => Promise<void>

interface AdministratorPageProps {
  title: string
  /** Vem antes do título, como a trilha de navegação. */
  trail?: ReactNode
  children: (checkRefusal: CheckRefusal) => ReactNode
}

/** Página que só existe para o administrador (AD-16), com os estados da sessão iguais em todas. */
export function AdministratorPage({ title, trail, children }: AdministratorPageProps) {
  const { session } = useSession()
  const location = useLocation()
  const { hasSessionEnded, isMissing, checkRefusal } = useRefusals()
  useFocusWhenRoleIsLost(session)
  // A sessão lida de novo diria "Você saiu"; quem a perdeu no meio vai a "Entrar", que pede para entrar de novo.
  const isSessionGone = hasSessionEnded && session.status !== 'open'
  if (isSessionGone || session.status === 'closed') return <Navigate to={signInPath(location)} replace />
  if (session.status === 'signed-out') return <Navigate to="/voce-saiu" replace />
  // Sem o título: a página não aparece antes de a API dizer quem está com a conta aberta.
  if (session.status === 'loading') return <p role="status">Abrindo…</p>
  if (isMissing || (session.status === 'open' && !session.administrator)) return <NotFound />
  return (
    <>
      <title>{`${title} | Jandaira`}</title>
      {trail}
      <h1>{title}</h1>
      {session.status === 'unavailable' && (
        <p role="alert">Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.</p>
      )}
      {session.status === 'open' && children(checkRefusal)}
    </>
  )
}

/**
 * Quem tirou o próprio papel e já estava em outra página do administrador a vê sumir quando a resposta chega. Se o foco
 * estava nela, vai ao conteúdo; se estava em outro lugar, fica onde está.
 */
function useFocusWhenRoleIsLost(session: SessionState) {
  const isAdministrator = session.status === 'open' && session.administrator
  const wasAdministrator = useRef(false)
  useEffect(() => {
    const hasLostRole = wasAdministrator.current && session.status === 'open' && !session.administrator
    wasAdministrator.current = isAdministrator
    if (hasLostRole && document.activeElement === document.body) document.querySelector<HTMLElement>('main')?.focus()
  }, [session, isAdministrator])
}

/**
 * A conta pode perder a sessão ou o papel com a página aberta, e o que o endereço pede pode não existir: a API é quem
 * diz, no pedido seguinte.
 */
function useRefusals() {
  const { refreshSession } = useSession()
  const [hasSessionEnded, setHasSessionEnded] = useState(false)
  const [isMissing, setIsMissing] = useState(false)

  const checkRefusal = useCallback(
    async (failure: unknown) => {
      if (!(failure instanceof ApiFailure)) return
      const isNotFound = failure.reason === 'not-found'
      if (!isSessionEnded(failure) && !isNotFound) return
      if (isNotFound) setIsMissing(true)
      else setHasSessionEnded(true)
      await refreshSession()
    },
    [refreshSession],
  )

  // O controle que estava com o foco sumiu com a página: sem isto, o foco cairia fora dela.
  useEffect(() => {
    if (isMissing) document.querySelector<HTMLElement>('main')?.focus()
  }, [isMissing])

  return { hasSessionEnded, isMissing, checkRefusal }
}
