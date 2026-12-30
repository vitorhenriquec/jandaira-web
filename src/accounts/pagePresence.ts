import { closeSession } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { isOpenPageMarkValid, removeOpenPageMark, saveOpenPageMark } from './openPageMark'

// Compartilhada: fica com cada página que conta como aberta.
const OPEN_PAGE_LOCK = 'jandaira-open-page'
// Exclusiva: abas restauradas juntas decidem uma de cada vez, sem que uma conte como aberta para a outra.
const OPENING_LOCK = 'jandaira-opening'
const RENEWAL_IN_MS = 10_000

/** O tempo entre abrir a página, ou voltar a ela, e sair dela. */
interface Visit {
  leaving: AbortController
  checking?: Promise<boolean>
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

  /** Encerra a sessão vencida, se houver, e devolve se a página conta como aberta. */
  function check(): Promise<boolean> {
    if (isCounted()) return Promise.resolve(true)
    const thisVisit = visit
    // Chamadas ao mesmo tempo dividem a conferência: com a API muda, cada uma custaria 20 segundos.
    thisVisit.checking ??= checkInLine(thisVisit.leaving.signal).finally(() => {
      thisVisit.checking = undefined
    })
    return thisVisit.checking
  }

  async function checkInLine(signal: AbortSignal): Promise<boolean> {
    // Sem esperar, a página que volta do congelamento veria a própria trava antiga como outra página aberta.
    await released
    const isOpen = await waitInLine(signal, async () => {
      if (isCounted()) return true
      const canStayOpen = (await isAnotherPageOpen()) || isOpenPageMarkValid() || (await closeExpiredSession())
      // A fila só anda depois de a página contar; senão, a próxima aba encerraria a sessão de novo.
      return canStayOpen && countAsOpen(signal)
    })
    return isOpen ?? false
  }

  function countAsOpen(signal: AbortSignal): Promise<boolean> {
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
   * Abre a conta com [openAccount]. A resposta de um encerramento apaga o cookie: na fila, ela não chega depois da
   * entrada, quando apagaria o da conta nova. Devolve nada se a pessoa saiu da página antes de chegar a vez dela.
   */
  async function enter<Opened>(openAccount: () => Promise<Opened>): Promise<Opened | undefined> {
    const { leaving, checking } = visit
    const { signal } = leaving
    await checking
    if (signal.aborted) return undefined
    // Com uma página contada, ninguém encerra nada, e uma resposta lenta não pode travar as outras abas.
    if (isCounted()) return openAccount()
    return waitInLine(signal, async () => {
      const opened = await openAccount()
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

  return { isCounted, check, enter, leave }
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
  try {
    await closeSession()
    return true
  } catch (error) {
    if (!(error instanceof ApiFailure)) throw error
    return false
  }
}

export const pagePresence = createPagePresence()
