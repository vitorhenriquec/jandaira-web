const PARAMETER = 'voltar'

interface Address {
  pathname: string
  search: string
  hash: string
}

/** Endereço de "Entrar" que, depois, leva de volta à página pedida. */
export function signInPath({ pathname, search, hash }: Address): string {
  return `/entrar?${PARAMETER}=${encodeURIComponent(pathname + search + hash)}`
}

/**
 * Lê a página pedida antes de entrar. Qualquer pessoa pode montar esse endereço, então só vale uma
 * página da própria Jandaira; o resto é ignorado.
 */
export function readReturnPath(search: string, origin: string): string | undefined {
  const requested = new URLSearchParams(search).get(PARAMETER)
  if (!requested?.startsWith('/')) return undefined
  const address = parseAddress(requested, origin)
  // "/.//site.com" fica na mesma origem, mas vira "//site.com", que o navegador entende como outro site.
  if (!address || address.origin !== origin || address.pathname.startsWith('//')) return undefined
  return address.pathname + address.search + address.hash
}

function parseAddress(text: string, origin: string): URL | undefined {
  try {
    return new URL(text, origin)
  } catch {
    // O navegador não entende o endereço, então não há página para onde voltar.
    return undefined
  }
}
