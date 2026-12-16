import { Navigate, useLocation } from 'react-router'
import { signInPath } from '../accounts/returnPath'
import { useSession } from '../accounts/SessionProvider'
import { NotFound } from './NotFound'

/** Porta de entrada das telas do administrador. Os destinos aparecem aqui quando as histórias deles ficam prontas. */
export function Administration() {
  const { session } = useSession()
  const location = useLocation()
  if (session.status === 'closed') return <Navigate to={signInPath(location)} replace />
  if (session.status === 'signed-out') return <Navigate to="/voce-saiu" replace />
  // Sem o título: a página não aparece antes de a API dizer quem está com a conta aberta.
  if (session.status === 'loading') return <p role="status">Abrindo…</p>
  // Para quem não é administrador, a página não existe (AD-16).
  if (session.status === 'open' && !session.administrator) return <NotFound />
  return (
    <>
      <title>Administração | Jandaira</title>
      <h1>Administração</h1>
      {session.status === 'unavailable' && (
        <p role="alert">Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.</p>
      )}
      {session.status === 'open' && (
        // No lugar da lista de destinos, entre as mesmas linhas.
        <p className="destinations-empty">As telas da Administração aparecem aqui à medida que ficam prontas.</p>
      )}
    </>
  )
}
