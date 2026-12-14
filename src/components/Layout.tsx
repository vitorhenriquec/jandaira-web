import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useSession } from '../accounts/SessionProvider'

/** Cabeçalho, conteúdo e rodapé de todas as páginas. */
export function Layout() {
  const content = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const previousPathname = useRef(pathname)
  const { refreshSession } = useSession()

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
          <AccountLink pathname={pathname} />
        </div>
      </header>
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

function AccountLink({ pathname }: { pathname: string }) {
  const { session } = useSession()
  if (session.status === 'loading') return null
  if (session.status === 'open') {
    return (
      <NavLink className="button button-secondary" to="/minhas-aulas">
        Minhas aulas
      </NavLink>
    )
  }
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
