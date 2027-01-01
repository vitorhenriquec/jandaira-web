import { Navigate, useLocation } from 'react-router'
import { signInPath } from '../accounts/returnPath'
import { useSession } from '../accounts/SessionProvider'

export function MyLessons() {
  const { session } = useSession()
  const location = useLocation()
  if (session.status === 'closed') return <Navigate to={signInPath(location)} replace />
  if (session.status === 'signed-out') return <Navigate to="/voce-saiu" replace />
  // Sem o título: a página da conta não aparece antes de a API dizer que há conta aberta.
  if (session.status === 'loading') return <p role="status">Abrindo…</p>
  return (
    <>
      <title>Minhas aulas | Jandaira</title>
      <h1>Minhas aulas</h1>
      {session.status === 'unavailable' && (
        <p role="alert">Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.</p>
      )}
      {session.status === 'open' && (
        <p>
          Você entrou como <strong>{session.accountName}</strong>.
        </p>
      )}
    </>
  )
}
