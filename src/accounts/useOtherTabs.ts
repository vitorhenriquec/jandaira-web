import { useCallback, useEffect, useRef } from 'react'

// O aviso entre abas é sempre este, sem nenhum dado da pessoa.
const CHANNEL_NAME = 'jandaira-session'
const SIGNED_OUT_MESSAGE = 'signed-out'

/** Ouve a saída feita em outra aba e devolve a função que avisa as outras da saída feita nesta. */
export function useOtherTabs(onSignedOut: () => void): () => void {
  const channel = useRef<BroadcastChannel>(null)

  useEffect(() => {
    const opened = new BroadcastChannel(CHANNEL_NAME)
    opened.onmessage = onSignedOut
    channel.current = opened
    return () => opened.close()
  }, [onSignedOut])

  return useCallback(() => channel.current?.postMessage(SIGNED_OUT_MESSAGE), [])
}
