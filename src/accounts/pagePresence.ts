import { closeSession } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { isOpenPageMarkValid, removeOpenPageMark, saveOpenPageMark } from './openPageMark'
import { hasPendingSignOut, removePendingSignOut, savePendingSignOut } from './pendingSignOut'

// Compartilhada: fica com cada página que conta como aberta.
const OPEN_PAGE_LOCK = 'jandaira-open-page'
// Exclusiva: abas restauradas juntas decidem uma de cada vez, sem que uma conte como aberta para a outra.
const OPENING_LOCK = 'jandaira-opening'
const RENEWAL_IN_MS = 10_000
// A recusa da proteção CSRF: a API não encerrou nada, e tentar de novo não mudaria isso.
const FORBIDDEN = 403

/** O tempo entre abrir a página, ou voltar a ela, e sair dela. */
interface Visit {
  leaving: AbortController
  checking?: Promise<boolean>
  retrying?: Promise<boolean>
}

const startVisit = (): Visit => ({ leaving: new AbortController() })

/** Diz se esta página conta como aberta (AD-26). Só uma página que conta pode pedir dado da conta. */
function createPagePresence() {
  let visit = startVisit()
  // Só existe enquanto a página conta como aberta.
  let stopCounting: (() => void) | undefined
  // Termina quando o navegador solta a trava da visita anterior.
  let released: Promise<void> = Promise.resolve()

  const isCounted = () => stopCounting !== undefined

  /** A página conta como aberta, e não há saída pendente: nada a encerrar antes de pedir dado da conta. */
  const isReady = () => isCounted() && !hasPendingSignOut()

  /** Encerra a sessão da saída pendente ou a vencida, se houver, e devolve se a página pode pedir dado da conta. */
  function check(): Promise<boolean> {
    if (isReady()) return Promise.resolve(true)
    const thisVisit = visit
    // Chamadas ao mesmo tempo dividem a conferência: com a API muda, cada uma custaria 20 segundos.
    thisVisit.checking ??= checkInLine(thisVisit.leaving.signal).finally(() => {
      thisVisit.checking = undefined
    })
    return thisVisit.checking
  }

  async function checkInLine(signal: AbortSignal): Promise<boolean> {
    // Sem esperar, a página que volta do congelamento veria a própria trava antiga como outra página aberta. A que já
    // conta não espera: a trava é dela mesma.
    if (!isCounted()) await released
    const isOpen = await waitInLine(signal, async () => {
      // Encerrada a saída pendente, não há mais sessão que possa estar vencida.
      if (hasPendingSignOut()) return !(await closePendingSession()) && countAsOpen(signal)
      if (isCounted()) return true
      const canStayOpen = (await isAnotherPageOpen()) || isOpenPageMarkValid() || (await closeExpiredSession())
      // A fila só anda depois de a página contar; senão, a próxima aba encerraria a sessão de novo.
      return canStayOpen && countAsOpen(signal)
    })
    return isOpen ?? false
  }

  async function countAsOpen(signal: AbortSignal): Promise<boolean> {
    if (isCounted()) return true
    return new Promise((resolve, reject) => {
      const hold = () =>
        new Promise<void>((letGo) => {
          // A pessoa saiu da página durante a conferência.
          if (signal.aborted) letGo()
          else startCounting(letGo)
          resolve(!signal.aborted)
        })
      released = navigator.locks.request(OPEN_PAGE_LOCK, { mode: 'shared' }, hold).catch(reject)
    })
  }

  function startCounting(letGo: () => void) {
    saveOpenPageMark()
    const renewal = setInterval(saveOpenPageMark, RENEWAL_IN_MS)
    stopCounting = () => {
      clearInterval(renewal)
      letGo()
    }
  }

  /**
   * Encerra a sessão por um toque em "Sair". A marca vem antes do pedido: a página pode ser fechada enquanto espera a
   * resposta. Sem a confirmação da API, ela fica. Devolve se a saída ainda estava por fazer quando chegou a vez dela:
   * se não estava, a sessão de agora pode ser a de quem acabou de entrar.
   */
  function signOut(): Promise<boolean> {
    savePendingSignOut()
    return navigator.locks.request(OPENING_LOCK, async () => {
      if (!hasPendingSignOut()) return false
      const failure = await closePendingSession()
      if (failure?.status !== FORBIDDEN) return true
      removePendingSignOut()
      throw failure
    })
  }

  /** Tenta de novo encerrar a sessão da saída pendente. Devolve se havia uma quando chegou a vez desta página. */
  function retrySignOut(): Promise<boolean> {
    if (!hasPendingSignOut()) return Promise.resolve(false)
    const thisVisit = visit
    // Com a API muda, cada tentativa custa 20 segundos: uma por vez, para a fila não crescer sem parar.
    thisVisit.retrying ??= retryInLine(thisVisit.leaving.signal).finally(() => {
      thisVisit.retrying = undefined
    })
    return thisVisit.retrying
  }

  async function retryInLine(signal: AbortSignal): Promise<boolean> {
    const wasPending = await waitInLine(signal, async () => {
      if (!hasPendingSignOut()) return false
      await closePendingSession()
      return true
    })
    return wasPending ?? false
  }

  /**
   * Abre a conta com [openAccount]. A resposta de um encerramento apaga o cookie: na fila, ela não chega depois da
   * entrada, quando apagaria o da conta nova. Devolve nada se a pessoa saiu da página antes de chegar a vez dela.
   */
  async function enter<Opened>(openAccount: () => Promise<Opened>): Promise<Opened | undefined> {
    const { leaving, checking } = visit
    const { signal } = leaving
    await checking
    if (signal.aborted) return undefined
    // Com uma página contada e sem saída pendente, ninguém encerra nada, e uma resposta lenta não pode travar as
    // outras abas.
    if (isReady()) return openAccount()
    return waitInLine(signal, async () => {
      const opened = await openAccount()
      // Entrar encerra a sessão antiga na API. Com a marca, a próxima tentativa encerraria a nova.
      removePendingSignOut()
      await countAsOpen(signal)
      return opened
    })
  }

  /**
   * Solta a trava de página aberta: com ela presa, o navegador não congelaria a página, ou ela contaria como aberta.
   * Um pedido já feito na fila continua nela até a resposta, que ainda pode mexer no cookie.
   */
  function leave() {
    if (stopCounting) saveOpenPageMark()
    stopCounting?.()
    stopCounting = undefined
    visit.leaving.abort()
    visit = startVisit()
  }

  return { isReady, check, signOut, retrySignOut, enter, leave }
}

/** Espera a vez na fila. Devolve nada se a pessoa saiu da página antes. */
async function waitInLine<Result>(signal: AbortSignal, action: () => Promise<Result>): Promise<Result | undefined> {
  try {
    return await navigator.locks.request(OPENING_LOCK, { signal }, action)
  } catch (error) {
    if (signal.aborted && error === signal.reason) return undefined
    throw error
  }
}

/** Só vale para uma página que não conta: a própria trava também apareceria aqui. */
async function isAnotherPageOpen(): Promise<boolean> {
  const { held = [] } = await navigator.locks.query()
  return held.some(({ name }) => name === OPEN_PAGE_LOCK)
}

/** Sem a marca, a sessão continua vencida até a API confirmar, mesmo depois de recarregar. */
async function closeExpiredSession(): Promise<boolean> {
  removeOpenPageMark()
  return !(await tryToCloseSession())
}

/** A marca só some com a confirmação da API. Devolve a falha, se houve. */
async function closePendingSession(): Promise<ApiFailure | undefined> {
  const failure = await tryToCloseSession()
  if (!failure) removePendingSignOut()
  return failure
}

async function tryToCloseSession(): Promise<ApiFailure | undefined> {
  try {
    await closeSession()
    return undefined
  } catch (error) {
    if (!(error instanceof ApiFailure)) throw error
    return error
  }
}

export const pagePresence = createPagePresence()
