import { Link } from 'react-router'

export function NotFound() {
  return (
    <section className="intro">
      <title>Página não encontrada | Jandaira</title>
      <h1>Não achamos esta página</h1>
      <p>O endereço pode ter mudado ou ter sido digitado com algum erro.</p>
      <Link className="button" to="/">
        Voltar para o início
      </Link>
    </section>
  )
}
