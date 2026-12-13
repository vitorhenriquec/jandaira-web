import { useEffect, useRef } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router'

/** Cabeçalho, conteúdo e rodapé de todas as páginas. */
export function Layout() {
  const content = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const previousPathname = useRef(pathname)

  // Ao trocar de página, leva o foco ao conteúdo para o leitor de tela anunciar a mudança.
  useEffect(() => {
    if (previousPathname.current !== pathname) content.current?.focus()
    previousPathname.current = pathname
  }, [pathname])

  return (
    <>
      <a className="skip-link" href="#conteudo">
        Ir para o conteúdo
      </a>
      <header className="header">
        <div className="container">
          <Link className="brand" to="/">
            <img src="/icon.svg" alt="" width="40" height="40" />
            <span>
              Jandaira
              <small>Aulas prontas para todos</small>
            </span>
          </Link>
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
