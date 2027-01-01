import { type AccountQuery, type ListedAccount, listAccounts } from '../api/accounts'
import type { ListRules, ListRequest } from '../lists/listAddress'
import type { ListPage } from '../lists/useListPage'

export type AccountSort = NonNullable<AccountQuery['sort']>
export type Role = NonNullable<AccountQuery['role']>

export const ROLE_NAMES: Record<Role, string> = { REVIEWER: 'Revisor', ADMINISTRATOR: 'Administrador' }

/** O filtro por papel: o valor no endereço, o papel na API, o botão e o título da lista. */
export const ROLE_FILTERS: { value: string; role?: Role; button: string; title: string }[] = [
  { value: '', button: 'Todos', title: 'Todas as contas' },
  { value: 'revisores', role: 'REVIEWER', button: 'Revisores', title: 'Revisores' },
  { value: 'administradores', role: 'ADMINISTRATOR', button: 'Administradores', title: 'Administradores' },
]

/** As ordens do campo "Ordenar por": o valor no endereço e o texto. */
export const ACCOUNT_ORDERS = [
  { value: 'nome-az', label: 'Nome, de A a Z' },
  { value: 'nome-za', label: 'Nome, de Z a A' },
  { value: 'cadastro-recente', label: 'Cadastro mais recente' },
  { value: 'cadastro-antigo', label: 'Cadastro mais antigo' },
]

export const ACCOUNT_LIST_RULES: ListRules<AccountSort> = {
  orders: { 'nome-az': 'NAME_ASC', 'nome-za': 'NAME_DESC', 'cadastro-recente': 'NEWEST', 'cadastro-antigo': 'OLDEST' },
  filter: { name: 'papel', values: ['revisores', 'administradores'] },
}

export function loadAccounts(request: ListRequest<AccountSort>, signal: AbortSignal): Promise<ListPage<ListedAccount>> {
  const { filter, search, ...page } = request
  const role = ROLE_FILTERS.find(({ value }) => value === filter)?.role
  return listAccounts({ ...page, role, search: search || undefined }, signal)
}
