import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useSession } from '../accounts/SessionProvider'
import { useSignOut } from '../accounts/useSignOut'

/** Cabeçalho, conteúdo e rodapé de todas as páginas. */
export function Layout() {
  const content = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const previousPathname = useRef(pathname)
  const { session, refreshSession } = useSession()
  const { failure, isSigningOut, leave } = useSignOut()
  const isAccountOpen = session.status === 'open'

  // Ao trocar de página, leva o foco ao título para o leitor de tela anunciar a mudança.
  useEffect(() => {
    if (previousPathname.current !== pathname) focusTitle(content.current)
    previousPathname.current = pathname
  }, [pathname])

  // A conta pode ter sido aberta em outra aba desde a última página.
  useEffect(() => {
    void refreshSession()
  }, [pathname, refreshSession])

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
          {isAccountOpen ? <AccountActions onSignOut={leave} /> : <CreateAccountLink pathname={pathname} />}
        </div>
      </header>
      {/* Vazia até haver aviso: o leitor de tela só anuncia o que muda em uma área que já existe. */}
      {isAccountOpen && (
        <div className="container sign-out-notice">
          <p role="status">{isSigningOut && 'Saindo…'}</p>
          <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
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

function CreateAccountLink({ pathname }: { pathname: string }) {
  const { session } = useSession()
  if (session.status === 'loading') return null
  // Na própria tela, o link repetiria o nome do botão que envia o cadastro.
  if (pathname === '/criar-conta') return null
  return (
    <Link className="button button-secondary" to="/criar-conta">
      Criar conta
    </Link>
  )
}

function focusTitle(content: HTMLElement | null) {
  const title = content?.querySelector('h1')
  if (!title) return
  title.tabIndex = -1
  title.focus()
}
