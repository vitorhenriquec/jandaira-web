const KEY = 'jandaira-pending-sign-out'
// Fixo: a marca só diz que existe, sem hora nem nada da pessoa ou da sessão.
const VALUE = 'yes'

/**
 * A marca "saída pendente" (AD-26): a pessoa tocou em "Sair", e a API ainda não confirmou que encerrou a sessão. Não
 * tem prazo.
 */
export function savePendingSignOut() {
  localStorage.setItem(KEY, VALUE)
}

export function removePendingSignOut() {
  localStorage.removeItem(KEY)
}

export function hasPendingSignOut(): boolean {
  return localStorage.getItem(KEY) !== null
}
