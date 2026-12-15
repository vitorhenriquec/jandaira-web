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
      {session.status === 'open' && !session.emailConfirmed && <EmailToConfirm email={session.accountEmail} />}
    </>
  )
}

/**
 * Fica até o e-mail ser confirmado, sem meio de fechar. Some sozinho: a sessão é lida de novo a cada página,
 * também depois da confirmação feita em outro aparelho.
 */
function EmailToConfirm({ email }: { email: string }) {
  return (
    <section className="notice" aria-labelledby="falta-confirmar">
      <h2 id="falta-confirmar">Conta criada. Falta confirmar o e-mail.</h2>
      <p>
        Enviamos uma mensagem para <strong className="long-word">{email}</strong>. Abra a mensagem e toque em
        "Confirmar meu e-mail".
      </p>
      <p>Até lá, você pode ler as aulas publicadas, mas não pode criar uma aula.</p>
      <p>O e-mail está errado? Saia e crie outra conta com o e-mail certo.</p>
    </section>
  )
}
