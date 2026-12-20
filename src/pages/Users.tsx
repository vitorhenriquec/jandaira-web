import { useCallback, useEffect, useRef } from 'react'
import { Link } from 'react-router'
import {
  ACCOUNT_LIST_RULES,
  ACCOUNT_ORDERS,
  type AccountSort,
  loadAccounts,
  ROLE_FILTERS,
  ROLE_NAMES,
} from '../accounts/accountList'
import { useRoleNotice } from '../accounts/RoleNoticeProvider'
import { useSession } from '../accounts/SessionProvider'
import type { ListedAccount } from '../api/accounts'
import { AdministratorPage, type CheckRefusal } from '../components/AdministratorPage'
import { Pagination } from '../components/Pagination'
import { RoleChangeNotice } from '../components/RoleChangeNotice'
import { MAXIMUM_SEARCH_LENGTH } from '../lists/listAddress'
import { describeListFailure } from '../lists/listFailure'
import { describeCount } from '../lists/pages'
import type { LoadList } from '../lists/useListPage'
import { usePagedList } from '../lists/usePagedList'

const ACCOUNT_NAMES = { one: 'conta', many: 'contas' }

export function Users() {
  // O título da aba não leva a busca, que pode ser o nome ou o e-mail de alguém.
  return (
    <AdministratorPage title="Usuários" trail={<Trail />}>
      {(checkRefusal) => <AccountList checkRefusal={checkRefusal} />}
    </AdministratorPage>
  )
}

function Trail() {
  return (
    <nav aria-label="Trilha" className="trail">
      <Link to="/administracao">Administração</Link>
      <span aria-hidden="true">›</span>
      <span aria-current="page">Usuários</span>
    </nav>
  )
}

function AccountList({ checkRefusal }: { checkRefusal: CheckRefusal }) {
  const list = useAccountList(checkRefusal)
  const notice = useNoticeOfFilter(list.filter)
  const title = useRef<HTMLHeadingElement>(null)
  const focusTitle = () => title.current?.focus()

  function goToPage(page: number) {
    list.goToPage(page)
    focusTitle()
  }

  function tryAgain() {
    list.tryAgain()
    // O botão some com o aviso, e o foco cairia fora da lista.
    focusTitle()
  }

  return (
    <div className="list-page">
      <p>Ache uma pessoa para dar ou tirar o papel de Revisor ou de Administrador.</p>
      {notice && <RoleChangeNotice notice={notice} checkRefusal={checkRefusal} onListOutdated={list.tryAgain} />}
      <RoleFilter value={list.filter} onChange={(filter) => list.change({ filter, search: '' })} />
      <h2 ref={title} tabIndex={-1}>
        {ROLE_FILTERS.find(({ value }) => value === list.filter)?.title}
      </h2>
      <div className="list-fields">
        <SearchField value={list.typed} onChange={list.type} />
        <OrderField value={list.order} onChange={(order) => list.change({ order })} />
      </div>
      {/* As duas áreas existem desde o início: o leitor de tela só anuncia o que muda dentro delas. */}
      <p role="status" className="list-count">
        {describeList(list)}
      </p>
      <div role="alert">
        {list.failure && (
          <div className="notice">
            <h2>A lista não abriu.</h2>
            <p>{describeListFailure(list.failure)}</p>
            <button type="button" className="button button-secondary" onClick={tryAgain}>
              Tentar de novo
            </button>
          </div>
        )}
      </div>
      {list.items.length > 0 && (
        <ul className="list" aria-busy={list.isLoading}>
          {list.items.map((account) => (
            <AccountItem key={account.id} account={account} listAddress={list.addressAfterTyping} />
          ))}
        </ul>
      )}
      <Pagination
        page={list.page}
        size={list.size}
        total={list.total}
        onPageChange={goToPage}
        onSizeChange={(size) => list.change({ size })}
      />
    </div>
  )
}

function useAccountList(checkRefusal: CheckRefusal) {
  const load: LoadList<ListedAccount, AccountSort> = useCallback(
    async (request, signal) => {
      try {
        return await loadAccounts(request, signal)
      } catch (error) {
        await checkRefusal(error)
        throw error
      }
    },
    [checkRefusal],
  )
  return usePagedList(ACCOUNT_LIST_RULES, load)
}

/** A mensagem "Pronto", que some quando a pessoa troca o filtro, também ao voltar. */
function useNoticeOfFilter(filter: string) {
  const { notice, clearNotice } = useRoleNotice()
  const shownFilter = useRef(filter)
  useEffect(() => {
    if (shownFilter.current !== filter) clearNotice()
    shownFilter.current = filter
  }, [filter, clearNotice])
  return notice
}

function describeList({ isLoading, failure, total, page, size, search }: ReturnType<typeof useAccountList>): string {
  if (isLoading) return 'Carregando as contas…'
  if (failure) return ''
  if (total > 0) return describeCount(total, page, size, ACCOUNT_NAMES)
  return search ? 'Ninguém achado. Tente outra parte do nome ou do e-mail.' : 'Ninguém tem este papel.'
}

interface ControlProps {
  value: string
  onChange: (value: string) => void
}

function RoleFilter({ value: current, onChange }: ControlProps) {
  return (
    <div role="group" aria-label="Quais contas mostrar" className="filter-buttons">
      {ROLE_FILTERS.map(({ value, button }) => (
        <button
          key={value}
          type="button"
          className="filter-button"
          aria-pressed={value === current}
          // Tocar de novo no mesmo papel não é trocar de filtro: a busca continua.
          onClick={() => value !== current && onChange(value)}
        >
          {button}
        </button>
      ))}
    </div>
  )
}

function SearchField({ value, onChange }: ControlProps) {
  return (
    <div className="list-search">
      <label className="field-label" htmlFor="busca">
        Procurar pelo nome ou e-mail
      </label>
      <input
        id="busca"
        className="field-input"
        type="search"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={MAXIMUM_SEARCH_LENGTH}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

function OrderField({ value: current, onChange }: ControlProps) {
  return (
    <div className="list-order">
      <label className="field-label" htmlFor="ordem">
        Ordenar por
      </label>
      <select id="ordem" className="field-input" value={current} onChange={(event) => onChange(event.target.value)}>
        {ACCOUNT_ORDERS.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  )
}

function AccountItem({ account, listAddress }: { account: ListedAccount; listAddress: string }) {
  const { session } = useSession()
  const isOwnAccount = session.status === 'open' && session.accountId === account.id
  return (
    <li>
      <p className="long-word">
        <strong>{account.name}</strong>
        {isOwnAccount && ' (você)'}
      </p>
      <p className="list-detail long-word">{account.email}</p>
      {account.role && <p className="role">{ROLE_NAMES[account.role]}</p>}
      {account.emailConfirmed && account.role !== 'ADMINISTRATOR' && (
        // Leva os parâmetros da lista, para voltar ao mesmo ponto.
        <Link className="change-role-link" to={`/administracao/usuarios/${account.id}/papel${listAddress}`}>
          Mudar papel<span className="visually-hidden"> de {account.name}</span>
        </Link>
      )}
      {!account.emailConfirmed && (
        <p className="list-detail">Ainda não confirmou o e-mail, então não pode ter papel.</p>
      )}
    </li>
  )
}
