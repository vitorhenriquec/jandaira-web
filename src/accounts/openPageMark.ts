const KEY = 'jandaira-open-page'
const TEN_MINUTES_IN_MS = 10 * 60 * 1000

/** A marca de página aberta (AD-26) guarda no aparelho só a hora, sem nada da pessoa nem da sessão. */
export function saveOpenPageMark() {
  localStorage.setItem(KEY, `${Date.now()}`)
}

export function removeOpenPageMark() {
  localStorage.removeItem(KEY)
}

/** Vale por 10 minutos. No futuro também: além disso, o relógio do aparelho mudou, e a marca não diz nada. */
export function isOpenPageMarkValid(): boolean {
  const savedAt = Number(localStorage.getItem(KEY) ?? NaN)
  // Uma marca ilegível vira NaN, que não passa na comparação.
  return Math.abs(Date.now() - savedAt) <= TEN_MINUTES_IN_MS
}
