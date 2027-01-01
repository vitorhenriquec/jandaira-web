import { type RefObject, useEffect, useRef } from 'react'

/** Verdadeiro enquanto o componente está na tela. Uma resposta atrasada não pode navegar nem mostrar mensagem. */
export function useIsOnScreen(): RefObject<boolean> {
  const isOnScreen = useRef(false)
  useEffect(() => {
    isOnScreen.current = true
    return () => {
      isOnScreen.current = false
    }
  }, [])
  return isOnScreen
}
