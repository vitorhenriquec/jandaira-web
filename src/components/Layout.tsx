import { useEffect, useRef } from 'react'
import { Link, matchPath, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useSession } from '../accounts/SessionProvider'
import { useSignOut } from '../accounts/useSignOut'

// "Minhas aulas" e a Administração levam a "Você saiu" assim que a pessoa sai.
const ACCOUNT_PATHS = [
  '/minhas-aulas',
  '/administracao',
  '/administracao/usuarios',
  '/administracao/usuarios/:accountId/papel',
]

const isAccountPage = (pathname: string) => ACCOUNT_PATHS.some((path) => matchPath(path, pathname))

/** Cabeçalho, conteúdo e rodapé de todas as páginas. */
export function Layout() {
  const content = useRef<HTMLElement>(null)
  const { pathname, key } = useLocation()
  const previousPathname = useRef(pathname)
  const lastReadPathname = useRef<string>(undefined)
  const { session, refreshSession, retryClosingSession, settlePendingSignOut } = useSession()
  const { isSigningOut, leave } = useSignOut()
  const isAccountOpen = session.status === 'open'
  const isAdministrator = session.status === 'open' && session.administrator

  // Ao trocar de página, leva o foco ao título para o leitor de tela anunciar a mudança, a não ser que a página nova
  // já o tenha levado a outro lugar, como a mensagem "Pronto".
  useEffect(() => {
    if (previousPathname.current !== pathname && !isFocusInside(content.current)) focusTitle(content.current)
    previousPathname.current = pathname
  }, [pathname])

  // A página da conta ainda precisa levar a "Você saiu". Depois disso, "voltar" com a saída pendente leva a "Entrar".
  useEffect(() => {
    if (session.status === 'signed-out' && !isAccountPage(pathname)) settlePendingSignOut()
  }, [session, pathname, settlePendingSignOut])

  // A conta pode ter sido aberta em outra aba desde a última página. Um toque que fica na mesma página, como o nome
  // Jandaira no início, só tenta de novo encerrar a sessão que falta: senão, cada filtro de lista faria mais um pedido.
  useEffect(() => {
    const isSamePage = lastReadPathname.current === pathname
    lastReadPathname.current = pathname
    // Quem acabou de sair fica em "Você saiu". A API diria que outra pessoa entrou, e a aba abriria a conta dela.
    if (session.status === 'signed-out' && (pathname === '/voce-saiu' || isAccountPage(pathname))) return
    void (isSamePage ? retryClosingSession() : refreshSession())
  }, [pathname, key, refreshSession, retryClosingSession])

  return (
    <>
      <a className="skip-link" href="#conteudo">
        Ir para o conteúdo
      </a>
      <header className="header">
        <div className="container header-content">
          <Link className="brand" to="/">
            <img src="/icon.svg" alt="" width="40" height="40" />
            <span>
              Jandaira
              <small>Aulas prontas para todos</small>
            </span>
          </Link>
          {isAdministrator && <AdministratorActions onSignOut={leave} />}
          {isAccountOpen && !isAdministrator && <AccountActions onSignOut={leave} />}
          {session.status === 'unavailable' && <UnknownAccountActions pathname={pathname} onSignOut={leave} />}
          {(session.status === 'closed' || session.status === 'signed-out') && <VisitorActions pathname={pathname} />}
        </div>
      </header>
      {/* Vazia até haver aviso: o leitor de tela só anuncia o que muda em uma área que já existe. */}
      {(isAccountOpen || session.status === 'unavailable') && (
        <div className="container sign-out-notice">
          <p role="status">{isSigningOut && 'Saindo…'}</p>
        </div>
      )}
      <main id="conteudo" ref={content} tabIndex={-1} className="container">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container">
          <p>
            <strong>Iniciativa independente, sem vínculo com o governo.</strong>
          </p>
          <p>A Jandaira é um projeto sem fins lucrativos e de código aberto.</p>
        </div>
      </footer>
      <ScrollRestoration />
    </>
  )
}

function AccountActions({ onSignOut }: { onSignOut: () => void }) {
  return (
    <div className="header-actions">
      <NavLink className="button button-secondary" to="/minhas-aulas">
        Minhas aulas
      </NavLink>
      <button type="button" className="button button-secondary" onClick={onSignOut}>
        Sair
      </button>
    </div>
  )
}

/**
 * O administrador não tem "Minhas aulas". "Administração" é navegação, um link sublinhado; na própria página, o
 * NavLink a marca com aria-current, e nas páginas de dentro ela volta a ser um link comum.
 */
function AdministratorActions({ onSignOut }: { onSignOut: () => void }) {
  return (
    <div className="header-actions">
      <nav aria-label="Principal">
        <NavLink className="nav-link" to="/administracao" end>
          Administração
        </NavLink>
      </nav>
      <button type="button" className="button button-secondary" onClick={onSignOut}>
        Sair
      </button>
    </div>
  )
}

/** A API não disse se há conta aberta. Se há, a pessoa ainda consegue sair dela. */
function UnknownAccountActions({ pathname, onSignOut }: { pathname: string; onSignOut: () => void }) {
  return (
    <div className="header-actions">
      <SignInLink pathname={pathname} />
      <button type="button" className="button button-secondary" onClick={onSignOut}>
        Sair
      </button>
    </div>
  )
}

/** Na própria tela, o link repetiria o nome do botão que envia o formulário. */
function SignInLink({ pathname }: { pathname: string }) {
  if (pathname === '/entrar') return null
  return (
    <Link className="button button-secondary" to="/entrar">
      Entrar
    </Link>
  )
}

function VisitorActions({ pathname }: { pathname: string }) {
  return (
    <div className="header-actions">
      <SignInLink pathname={pathname} />
      {/* Pelo mesmo motivo do link "Entrar". */}
      {pathname !== '/criar-conta' && (
        <Link className="button button-secondary" to="/criar-conta">
          Criar conta
        </Link>
      )}
    </div>
  )
}

/** O próprio conteúdo não conta: a página "não encontrada" o deixa com o foco ao sair. */
function isFocusInside(content: HTMLElement | null): boolean {
  const focused = document.activeElement
  return focused !== content && content?.contains(focused) === true
}

function focusTitle(content: HTMLElement | null) {
  const title = content?.querySelector('h1')
  if (!title) return
  title.tabIndex = -1
  title.focus()
}
