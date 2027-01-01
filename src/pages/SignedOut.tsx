import { Link, Navigate } from 'react-router'
import { useSession } from '../accounts/SessionProvider'

/**
 * Só diz que a pessoa saiu quando a API confirma que não há conta aberta, ou com a saída pendente: a conta já fechou
 * neste aparelho, e a sessão acaba na API quando a conexão volta.
 */
export function SignedOut() {
  const { session } = useSession()
  if (session.status === 'loading') return <p role="status">Abrindo…</p>
  if (session.status === 'open') return <Navigate to="/minhas-aulas" replace />
  if (session.status === 'unavailable') return <Navigate to="/" replace />
  return (
    <section className="intro">
      <title>Você saiu | Jandaira</title>
      <h1>Você saiu da Jandaira</h1>
      <p>Suas aulas não ficaram guardadas neste aparelho. Para vê-las, entre de novo.</p>
      <Link className="button" to="/entrar">
        Entrar
      </Link>
    </section>
  )
}
