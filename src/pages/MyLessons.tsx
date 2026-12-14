import { Navigate } from 'react-router'
import { useSession } from '../accounts/SessionProvider'

export function MyLessons() {
  const { session } = useSession()
  if (session.status === 'closed') return <Navigate to="/" replace />
  return (
    <>
      <title>Minhas aulas | Jandaira</title>
      <h1>Minhas aulas</h1>
      {session.status === 'loading' && <p role="status">Abrindo…</p>}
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
