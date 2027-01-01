import { Link } from 'react-router'
import { AdministratorPage } from '../components/AdministratorPage'

/** Porta de entrada das telas do administrador. Os destinos aparecem aqui quando as histórias deles ficam prontas. */
export function Administration() {
  return (
    <AdministratorPage title="Administração">
      {() => (
        <ul className="destinations">
          <li>
            <Link className="destination-link" to="/administracao/usuarios">
              Usuários
            </Link>
            <p>Ache uma pessoa e dê ou retire o papel de Revisor ou de Administrador.</p>
          </li>
        </ul>
      )}
    </AdministratorPage>
  )
}
