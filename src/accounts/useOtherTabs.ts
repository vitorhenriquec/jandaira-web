import { useEffect } from 'react'

/**
 * O aviso entre abas é sempre um destes, sem nenhum dado da pessoa: "a pessoa saiu", "a sessão acabou sem
 * a pessoa sair" ou "a conta aberta pode ser outra; confira com a API".
 */
type TabMessage = 'signed-out' | 'session-ended' | 'check-session'

const channel = new BroadcastChannel('jandaira-session')

export function tellOtherTabs(message: TabMessage) {
  channel.postMessage(message)
}

/** Ouve o que aconteceu com a conta nas outras abas. */
export function useOtherTabs(onMessage: (message: TabMessage) => void) {
  useEffect(() => {
    const listen = ({ data }: MessageEvent<TabMessage>) => onMessage(data)
    channel.addEventListener('message', listen)
    return () => channel.removeEventListener('message', listen)
  }, [onMessage])
}
