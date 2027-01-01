import { randomUUID } from 'node:crypto'
import { type BrowserContext, expect, type Page, type Route } from '@playwright/test'
import type {
  AccountRole,
  ChangeRoleRequest,
  CreateAccountRequest,
  EmailConfirmationDetails,
  ListedAccount,
  Session,
  SignInRequest,
} from '../../src/api/accounts'
import type { components } from '../../src/api/schema'

type Problem = components['schemas']['Problem']
type WrongResetCodeProblem = components['schemas']['WrongResetCodeProblem']
type TooManyResetCodesProblem = components['schemas']['TooManyResetCodesProblem']
type TooManySignUpsProblem = components['schemas']['TooManySignUpsProblem']

/** O mesmo Problem da API para link usado, vencido, trocado e desconhecido. */
const GONE: Problem = {
  status: 410,
  title: 'Este link não vale mais',
  detail: 'Se você já confirmou o e-mail, é só entrar.',
  errors: [],
}

/** O mesmo Problem da API para o código vencido, usado, trocado ou com 5 erros: o título é o do código errado. */
const CODE_GONE: Problem = {
  status: 410,
  title: 'Código inválido',
  detail: 'Peça outro código e use o número da mensagem mais nova.',
  errors: [],
}

const wrongCode = (remainingAttempts: number): WrongResetCodeProblem => ({
  status: 422,
  title: 'Código inválido',
  detail: 'Confira os 6 números da mensagem mais nova.',
  errors: [],
  remainingAttempts,
})

const MAXIMUM_CODE_FAILURES = 5

/** O nome da marca de página aberta no aparelho. */
export const OPEN_PAGE_MARK = 'jandaira-open-page'

/** O nome da marca de saída pendente no aparelho. */
export const PENDING_SIGN_OUT_MARK = 'jandaira-pending-sign-out'

/** Tudo o que o site pode guardar no aparelho: a marca, só com a hora. */
export const onlyTheMark = { [OPEN_PAGE_MARK]: expect.stringMatching(/^\d{13}$/) }

/** Com a saída pendente, também a marca dela, sempre com o mesmo valor. */
export const onlyTheTwoMarks = { ...onlyTheMark, [PENDING_SIGN_OUT_MARK]: 'yes' }

const PERMISSION_GONE: Problem = {
  status: 410,
  title: 'Passaram 15 minutos',
  detail: 'Passaram 15 minutos desde que você usou o código. Peça outro para trocar a senha.',
  errors: [],
}

/** O endereço e o corpo de cada pedido à página do link: o código só pode estar no corpo. */
export interface ConfirmationRequest {
  url: string
  body: unknown
}

/** Faz o papel da API em todas as abas do navegador, com os tipos gerados do OpenAPI. A CI não tem a API real. */
export class SimulatedApi {
  readonly receivedSignUps: CreateAccountRequest[] = []
  readonly receivedHeaders: Record<string, string>[] = []
  readonly receivedSignIns: SignInRequest[] = []
  readonly receivedSignOuts: Record<string, string>[] = []
  readonly receivedConfirmationRequests: ConfirmationRequest[] = []
  /** Os cabeçalhos de cada "Enviar a mensagem de novo". */
  readonly receivedConfirmationEmailRequests: Record<string, string>[] = []
  private answerConfirmationEmailRequest: (route: Route) => Promise<void> = (route) =>
    this.requestConfirmationEmail(route)
  /** Os links que ainda valem, pelo código. */
  private readonly confirmationLinks = new Map<string, EmailConfirmationDetails>()
  private answerConfirmation: (route: Route) => Promise<void> = (route) => this.confirmEmail(route)
  private readonly accounts = new Map<string, { password: string; session: Session }>()
  private session: Session | null = null
  private answerSignUp: (route: Route) => Promise<void> = (route) => this.createAccount(route)
  private answerSignIn: (route: Route) => Promise<void> = (route) => this.signIn(route)
  private answerSignOut: (route: Route) => Promise<void> = (route) => this.closeAccount(route)
  /** O endereço e o corpo de cada pedido de "Esqueci a senha": o e-mail, o código e a senha só podem estar no corpo. */
  readonly receivedPasswordResets: ConfirmationRequest[] = []
  /** O estado de cada código, por "e-mail:código". Código que não está aqui não confere. */
  private readonly resetCodes = new Map<string, 'valid' | 'gone'>()
  /** Os códigos errados desde o último pedido, por e-mail. O e-mail que não está aqui não pediu código. */
  private readonly resetCodeFailures = new Map<string, number>()
  private answerResetCodeRequest: (route: Route) => Promise<void> = (route) => this.acceptRequest(route)
  /** O e-mail do código certo, enquanto a permissão de troca vale. Faz o papel do cookie, que o site não lê. */
  private permittedEmail: string | null = null
  private answerResetCodeCheck: (route: Route) => Promise<void> = (route) => this.checkResetCode(route)
  private answerPasswordChange: (route: Route) => Promise<void> = (route) => this.changePassword(route)
  /** Os parâmetros de cada pedido da lista de usuários. */
  readonly receivedLists: Record<string, string>[] = []
  /** Na ordem do cadastro, da mais antiga para a mais nova. */
  private readonly listedAccounts: ListedAccount[] = []
  /** A conta e o corpo de cada pedido de troca de papel. */
  readonly receivedRoleChanges: ({ id: string } & ChangeRoleRequest)[] = []
  /** As mudanças de papel de cada conta, da mais velha para a mais nova. */
  private readonly roleChanges = new Map<string, string[]>()
  private roleAnswerReleased = Promise.resolve()
  private roleRequestReleased = Promise.resolve()
  private isNextAccountReadLost = false
  /** A espera em segundos, enquanto a API recusa conferir a senha de quem muda um papel. */
  private passwordWait: number | null = null
  private listReleased = Promise.resolve()
  private readReleased = Promise.resolve()
  private isDown = false
  private isOffline = false

  private constructor(private readonly context: BrowserContext) {}

  /**
   * Sem dizer o contrário, o aparelho tem a marca de uma página que estava aberta agora há pouco: sem ela, o site
   * encerraria a conta que o teste abre direto na API.
   */
  static async start(context: BrowserContext, { hasRecentMark = true } = {}): Promise<SimulatedApi> {
    const api = new SimulatedApi(context)
    if (hasRecentMark) await context.addInitScript(saveMarkIfMissing, OPEN_PAGE_MARK)
    await context.route('**/api/v1/session', (route) => {
      const method = route.request().method()
      if (method === 'DELETE') return api.receiveSignOut(route)
      return method === 'POST' ? api.receiveSignIn(route) : api.answerSession(route)
    })
    // O mesmo endereço, com ou sem os parâmetros da lista.
    await context.route(/\/api\/v1\/accounts(\?.*)?$/, (route) =>
      route.request().method() === 'GET' ? api.receiveList(route) : api.receiveSignUp(route),
    )
    await context.route('**/api/v1/accounts/*', (route) => api.receiveAccountRead(route))
    await context.route('**/api/v1/accounts/*/role', (route) => api.receiveRoleChange(route))
    await context.route('**/api/v1/email-confirmation/details', (route) => api.receiveConfirmationDetails(route))
    await context.route('**/api/v1/email-confirmation', (route) => api.receiveConfirmation(route))
    await context.route('**/api/v1/email-confirmation/requests', (route) => api.receiveConfirmationEmailRequest(route))
    await context.route('**/api/v1/password-reset/requests', (route) =>
      api.receivePasswordReset(route, api.answerResetCodeRequest),
    )
    await context.route('**/api/v1/password-reset/code', (route) => api.receivePasswordReset(route, api.answerResetCodeCheck))
    await context.route('**/api/v1/password-reset/password', (route) =>
      api.receivePasswordReset(route, api.answerPasswordChange),
    )
    return api
  }

  /**
   * O mesmo nome é a mesma conta, a não ser que o teste dê outro identificador. Sem dizer o contrário, o e-mail
   * já está confirmado, e a conta não é de administrador.
   */
  openAccount(
    accountName: string,
    accountId = accountName,
    { email = 'ana@exemplo.com', emailConfirmed = true, administrator = false } = {},
  ) {
    this.session = { accountId, accountName, accountEmail: email, emailConfirmed, administrator, reviewer: false }
  }

  /** A conta existe, mas não está aberta. */
  registerAccount(
    email: string,
    password: string,
    accountName: string,
    accountId = accountName,
    { administrator = false } = {},
  ) {
    const session = { accountId, accountName, accountEmail: email, emailConfirmed: true, administrator, reviewer: false }
    this.accounts.set(email, { password, session })
  }

  /** O comando no servidor dá o papel de Administrador à conta aberta: a próxima leitura da sessão já diz isso. */
  grantAdministrator() {
    if (this.session) this.session = { ...this.session, administrator: true }
  }

  /** Outro administrador retira o papel da conta aberta: o pedido seguinte já é recusado. */
  revokeAdministrator() {
    if (this.session) this.session = { ...this.session, administrator: false }
  }

  /** Contas da lista de usuários, da mais antiga para a mais nova. */
  addListedAccounts(...accounts: ListedAccount[]) {
    this.listedAccounts.push(...accounts)
  }

  /** Outro administrador muda o papel de uma conta da lista: o que a tela leu dela fica velho. */
  changeRoleElsewhere(id: string, role: ListedAccount['role']) {
    const account = this.listedAccounts.find((listed) => listed.id === id)
    if (!account) throw new Error(`A conta ${id} não está na lista`)
    account.role = role
    this.roleChanges.set(id, [...(this.roleChanges.get(id) ?? []), randomUUID()])
  }

  /** As próximas trocas de papel valem na hora, mas a resposta só chega depois. */
  delayRoleAnswers(): () => void {
    const { released, release } = createGate()
    this.roleAnswerReleased = released
    return release
  }

  /** As próximas trocas de papel demoram a chegar à API: até lá, nada muda, e a sessão ainda diz o papel antigo. */
  holdRoleChanges(): () => void {
    const { released, release } = createGate()
    this.roleRequestReleased = released
    return release
  }

  /** Muitas senhas erradas: a conta aberta precisa esperar para confirmar a senha. Nulo acaba com a espera. */
  limitPasswordChecks(waitInSeconds: number | null) {
    this.passwordWait = waitInSeconds
  }

  /** O servidor não responde só à próxima leitura de uma conta. */
  loseNextAccountRead() {
    this.isNextAccountReadLost = true
  }

  /** Segura só o próximo pedido da lista, até a função devolvida ser chamada. Os seguintes são atendidos na hora. */
  holdNextList(): () => void {
    const { released, release } = createGate()
    this.listReleased = released
    return release
  }

  /** Um link de confirmação que vale, para a conta com este nome e e-mail. */
  addConfirmationLink(code: string, accountName: string, accountEmail: string) {
    this.confirmationLinks.set(code, { accountName, accountEmail })
  }

  /** A conta confirma o e-mail em outro aparelho: a próxima leitura da sessão já diz isso. */
  confirmElsewhere() {
    if (this.session) this.session = { ...this.session, emailConfirmed: true }
  }

  /** Segura as confirmações até a função devolvida ser chamada. */
  holdConfirmations(): () => void {
    const { released, release } = createGate()
    this.answerConfirmation = async (route) => {
      await released
      await this.confirmEmail(route)
    }
    return release
  }

  /** Recusa "Enviar a mensagem de novo" por excesso de pedidos, com a espera em Retry-After. */
  limitConfirmationEmails(waitInSeconds: number) {
    const problem: Problem = { status: 429, title: 'Muitos pedidos', detail: 'Espere.', errors: [] }
    this.answerConfirmationEmailRequest = (route) =>
      route.fulfill({
        status: 429,
        headers: { 'Retry-After': `${waitInSeconds}` },
        contentType: 'application/problem+json',
        body: JSON.stringify(problem),
      })
  }

  /** A espera acabou: os pedidos de outra mensagem voltam a ser aceitos. */
  resetConfirmationEmails() {
    this.answerConfirmationEmailRequest = (route) => this.requestConfirmationEmail(route)
  }

  /** Segura os pedidos de outra mensagem até a função devolvida ser chamada. */
  holdConfirmationEmails(): () => void {
    const { released, release } = createGate()
    this.answerConfirmationEmailRequest = async (route) => {
      await released
      await this.requestConfirmationEmail(route)
    }
    return release
  }

  /** Um código que a mensagem trouxe para o e-mail: vale, ou venceu, já foi usado ou foi trocado por um mais novo. */
  addResetCode(email: string, code: string, state: 'valid' | 'gone' = 'valid') {
    this.resetCodes.set(`${email}:${code}`, state)
    if (!this.resetCodeFailures.has(email)) this.resetCodeFailures.set(email, 0)
  }

  /** Recusa os pedidos de código por excesso, com a espera em Retry-After e o limite que barrou. */
  limitResetCodeRequests(limit: TooManyResetCodesProblem['limit'], waitInSeconds: number) {
    const problem: TooManyResetCodesProblem = {
      status: 429,
      title: 'Muitos pedidos',
      detail: 'Espere os segundos indicados em Retry-After para pedir outro código.',
      errors: [],
      limit,
    }
    this.answerResetCodeRequest = (route) =>
      route.fulfill({
        status: 429,
        headers: { 'Retry-After': `${waitInSeconds}` },
        contentType: 'application/problem+json',
        body: JSON.stringify(problem),
      })
  }

  /** A espera acabou: os pedidos de código voltam a ser aceitos. */
  liftResetCodeLimit() {
    this.answerResetCodeRequest = (route) => this.acceptRequest(route)
  }

  /** Segura as conferências do código até a função devolvida ser chamada. */
  holdResetCodeChecks(): () => void {
    const { released, release } = createGate()
    this.answerResetCodeCheck = async (route) => {
      await released
      await this.checkResetCode(route)
    }
    return release
  }

  /** Passam 15 minutos desde o código certo: a troca é recusada. */
  expireResetPermission() {
    this.permittedEmail = null
  }

  /** Recusa a próxima senha nova, como a API faz com uma senha fora da regra. A permissão continua. */
  refuseNextPassword(errors: Problem['errors']) {
    const problem: Problem = { status: 422, title: 'Confira os campos', detail: 'Corrija.', errors }
    this.answerPasswordChange = async (route) => {
      this.answerPasswordChange = (next) => this.changePassword(next)
      await route.fulfill({ status: 422, contentType: 'application/problem+json', body: JSON.stringify(problem) })
    }
  }

  /** Segura as trocas de senha até a função devolvida ser chamada. */
  holdPasswordChanges(): () => void {
    const { released, release } = createGate()
    this.answerPasswordChange = async (route) => {
      await released
      await this.changePassword(route)
    }
    return release
  }

  /** A sessão acaba no servidor, e nenhuma aba fica sabendo. */
  endSession() {
    this.session = null
  }

  /** O Caddy responde assim, em texto puro, quando a API está desligada. */
  goDown() {
    this.isDown = true
  }

  comeBack() {
    this.isDown = false
  }

  /** O Playwright atende o pedido antes de olhar a rede, então a falta dela precisa ser dita nos dois lugares. */
  async setOffline(isOffline: boolean) {
    this.isOffline = isOffline
    await this.context.setOffline(isOffline)
  }

  /** Recusa os cadastros, como a API faz com um e-mail que já tem conta ou um campo ruim. */
  refuseSignUps(status: 409 | 422, errors: Problem['errors']) {
    const problem: Problem = { status, title: 'Recusado', detail: 'Corrija os campos.', errors }
    this.answerSignUp = (route) =>
      route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify(problem) })
  }

  /**
   * Recusa os cadastros por excesso na rede, com o limite que barrou. Sem ele, o corpo não o diz; sem os segundos, a
   * resposta chega sem Retry-After.
   */
  limitSignUps(limit?: TooManySignUpsProblem['limit'], waitInSeconds?: number) {
    const problem: Problem & Partial<TooManySignUpsProblem> = {
      status: 429,
      title: 'Muitos cadastros',
      detail: 'Espere os segundos indicados em Retry-After para criar a conta.',
      errors: [],
      limit,
    }
    const headers: Record<string, string> = waitInSeconds === undefined ? {} : { 'Retry-After': `${waitInSeconds}` }
    this.answerSignUp = (route) =>
      route.fulfill({ status: 429, headers, contentType: 'application/problem+json', body: JSON.stringify(problem) })
  }

  /** A espera acabou: os cadastros voltam a ser aceitos. */
  liftSignUpLimit() {
    this.answerSignUp = (route) => this.createAccount(route)
  }

  /** Segura as respostas até a função devolvida ser chamada. */
  holdSignUps(): () => void {
    const { released, release } = createGate()
    this.answerSignUp = async (route) => {
      await released
      await this.createAccount(route)
    }
    return release
  }

  /** A conta é criada na hora, mas a resposta só chega depois. */
  delaySignUpAnswers(): () => void {
    const { released, release } = createGate()
    this.answerSignUp = (route) => this.createAccount(route, released)
    return release
  }

  /** Recusa as entradas por excesso de tentativas. Sem os segundos, a resposta chega sem Retry-After. */
  limitSignIns(waitInSeconds?: number) {
    const problem: Problem = { status: 429, title: 'Muitas tentativas', detail: 'Espere.', errors: [] }
    const headers: Record<string, string> = waitInSeconds === undefined ? {} : { 'Retry-After': `${waitInSeconds}` }
    this.answerSignIn = (route) =>
      route.fulfill({ status: 429, headers, contentType: 'application/problem+json', body: JSON.stringify(problem) })
  }

  /** A espera acabou: cada entrada volta a valer pelo e-mail e pela senha. */
  liftSignInLimit() {
    this.answerSignIn = (route) => this.signIn(route)
  }

  holdSignIns(): () => void {
    const { released, release } = createGate()
    this.answerSignIn = async (route) => {
      await released
      await this.signIn(route)
    }
    return release
  }

  /** A conta é aberta na hora, mas a resposta só chega depois. */
  delaySignInAnswers(): () => void {
    const { released, release } = createGate()
    this.answerSignIn = (route) => this.signIn(route, released)
    return release
  }

  /** A conta é aberta, mas a conexão cai antes de a resposta chegar. Só na primeira vez. */
  loseFirstSignInAnswer() {
    this.answerSignIn = async (route) => {
      this.answerSignIn = (next) => this.signIn(next)
      this.session = this.findAccount(route) ?? this.session
      await route.abort('connectionreset')
    }
  }

  neverAnswerSignIns() {
    this.answerSignIn = () => new Promise(() => {})
  }

  holdSignOuts(): () => void {
    const { released, release } = createGate()
    this.answerSignOut = async (route) => {
      await released
      await this.closeAccount(route)
    }
    return release
  }

  /** Cada resposta guarda quem estava com a conta aberta na hora do pedido, mas só chega depois. */
  delaySessionAnswers(): () => void {
    const { released, release } = createGate()
    this.readReleased = released
    return () => {
      this.readReleased = Promise.resolve()
      release()
    }
  }

  /** Os pedidos de sessão desta aba demoram a chegar à API: a resposta diz quem está com a conta só depois. */
  async holdSessionRequests(tab: Page): Promise<() => void> {
    const { released, release } = createGate()
    await tab.route('**/api/v1/session', async (route) => {
      await released
      await route.fallback()
    })
    return release
  }

  /** A sessão é encerrada na hora, mas a resposta só chega depois. */
  delaySignOutAnswers(): () => void {
    const { released, release } = createGate()
    this.answerSignOut = (route) => this.closeAccount(route, released)
    return release
  }

  /** A sessão é encerrada, mas a conexão cai antes de a resposta chegar. */
  loseSignOutAnswers() {
    this.answerSignOut = async (route) => {
      this.endSession()
      await route.abort('connectionreset')
    }
  }

  /** Como a API sem o cabeçalho da proteção CSRF: a recusa não mexe na conta aberta. */
  refuseSignOuts() {
    this.answerSignOut = (route) => this.answerProblem(route, 403, 'Pedido recusado')
  }

  /** A API volta a encerrar as sessões na hora. */
  answerSignOuts() {
    this.answerSignOut = (route) => this.closeAccount(route)
  }

  neverAnswerSignOuts() {
    this.answerSignOut = () => new Promise(() => {})
  }

  neverAnswerSignUps() {
    this.answerSignUp = () => new Promise(() => {})
  }

  private async receivePasswordReset(route: Route, answer: (route: Route) => Promise<void>) {
    this.receivedPasswordResets.push({ url: route.request().url(), body: route.request().postDataJSON() })
    this.receivedHeaders.push(route.request().headers())
    if (await this.isOutOfReach(route)) return
    await answer(route)
  }

  /** Como a API: a mesma resposta, com ou sem conta, e a contagem de erros recomeça. */
  private async acceptRequest(route: Route) {
    const email = this.readEmail(route)
    // O código que chegou a 5 erros continua recusado depois do pedido novo.
    if (this.hasNoAttemptsLeft(email)) this.endResetCodes(email)
    this.resetCodeFailures.set(email, 0)
    await route.fulfill({ status: 202 })
  }

  /** Como a API: sem pedido não há o que tentar, e o quinto erro acaba com o código, mesmo o certo. */
  private async checkResetCode(route: Route) {
    const email = this.readEmail(route)
    const { code } = route.request().postDataJSON() as { code: string }
    const state = this.resetCodes.get(`${email}:${code}`)
    if (!state) return this.countResetCodeFailure(route, email)
    if (state === 'gone' || this.hasNoAttemptsLeft(email)) return this.fulfillProblem(route, CODE_GONE)
    this.permittedEmail = email
    await route.fulfill({ status: 204 })
  }

  private async countResetCodeFailure(route: Route, email: string) {
    const failures = this.resetCodeFailures.get(email)
    if (failures === undefined) return this.fulfillProblem(route, CODE_GONE)
    this.resetCodeFailures.set(email, failures + 1)
    const remaining = MAXIMUM_CODE_FAILURES - failures - 1
    await this.fulfillProblem(route, remaining > 0 ? wrongCode(remaining) : CODE_GONE)
  }

  private hasNoAttemptsLeft(email: string): boolean {
    return (this.resetCodeFailures.get(email) ?? 0) >= MAXIMUM_CODE_FAILURES
  }

  private endResetCodes(email: string) {
    for (const key of this.resetCodes.keys()) if (key.startsWith(`${email}:`)) this.resetCodes.set(key, 'gone')
  }

  private readEmail(route: Route): string {
    return (route.request().postDataJSON() as { email: string }).email.trim().toLowerCase()
  }

  /** Troca a senha da conta do código, gasta a permissão e fecha a conta em todos os aparelhos. */
  private async changePassword(route: Route) {
    const email = this.permittedEmail
    if (!email) return this.fulfillProblem(route, PERMISSION_GONE)
    const { password } = route.request().postDataJSON() as { password: string }
    const account = this.accounts.get(email)
    if (account) this.accounts.set(email, { ...account, password })
    this.endResetCodes(email)
    this.permittedEmail = null
    this.endSession()
    await route.fulfill({ status: 204 })
  }

  private fulfillProblem(route: Route, problem: Problem) {
    return route.fulfill({ status: problem.status, contentType: 'application/problem+json', body: JSON.stringify(problem) })
  }

  /** Como a API: 401 sem conta aberta e 404 sem o papel, antes de olhar os parâmetros. */
  private async receiveList(route: Route) {
    const parameters = Object.fromEntries(new URL(route.request().url()).searchParams)
    this.receivedLists.push(parameters)
    const released = this.listReleased
    this.listReleased = Promise.resolve()
    await released
    if (await this.isOutOfReach(route)) return
    if (!this.session) return this.answerProblem(route, 401, 'Nenhuma conta aberta')
    if (!this.session.administrator) return this.answerProblem(route, 404, 'Not Found')
    await route.fulfill({ json: this.findListedAccounts(parameters) })
  }

  private findListedAccounts({ search = '', role, sort = 'NAME_ASC', page = '0', size = '20' }: Record<string, string>) {
    const terms = toSearchText(search).split(/\s+/).filter(Boolean)
    const found = this.listedAccounts.filter(
      (account) =>
        (!role || account.role === role) &&
        terms.every((term) => [account.name, account.email].some((text) => toSearchText(text).includes(term))),
    )
    const byName = (one: ListedAccount, other: ListedAccount) =>
      toSearchText(one.name).localeCompare(toSearchText(other.name))
    if (sort.startsWith('NAME')) found.sort(byName)
    if (sort === 'NAME_DESC' || sort === 'NEWEST') found.reverse()
    const first = Number(page) * Number(size)
    return { items: found.slice(first, first + Number(size)), total: found.length }
  }

  private async receiveAccountRead(route: Route) {
    if (await this.isOutOfReach(route)) return
    if (this.isNextAccountReadLost) {
      this.isNextAccountReadLost = false
      return route.abort('connectionreset')
    }
    const account = await this.findAccountToChange(route)
    if (account) await route.fulfill({ json: this.toAccountRole(account) })
  }

  /** Na ordem da API: a última mudança, a senha, o último administrador, e então o papel muda com mais uma linha. */
  private async receiveRoleChange(route: Route) {
    await this.roleRequestReleased
    if (await this.isOutOfReach(route)) return
    const account = await this.findAccountToChange(route)
    if (!account) return
    const change = route.request().postDataJSON() as ChangeRoleRequest
    this.receivedRoleChanges.push({ id: account.id, ...change })
    this.receivedHeaders.push(route.request().headers())
    if (this.toAccountRole(account).lastRoleChange !== change.lastRoleChange) {
      return this.answerProblem(route, 409, 'O papel já mudou')
    }
    const refuse = this.findRoleRefusal(account, change)
    if (refuse) {
      await this.roleAnswerReleased
      return refuse(route)
    }
    if (account.role !== change.role) this.changeOwnOrOtherRole(account, change.role)
    const json = this.toAccountRole(account)
    await this.roleAnswerReleased
    await route.fulfill({ json })
  }

  private findRoleRefusal(account: ListedAccount, change: ChangeRoleRequest) {
    if (account.role !== 'ADMINISTRATOR' && change.role !== 'ADMINISTRATOR') return undefined
    if (!change.password) return this.refuseField('password', 'REQUIRED')
    const { passwordWait } = this
    if (passwordWait !== null) return (route: Route) => this.answerTooManyPasswords(route, passwordWait)
    if (change.password !== this.findOpenPassword()) return this.refuseField('password', 'WRONG')
    if (change.role !== 'ADMINISTRATOR' && this.isOnlyAdministrator(account)) {
      return this.refuseField('role', 'LAST_ADMINISTRATOR')
    }
    return undefined
  }

  private refuseField(field: string, code: string) {
    const problem: Problem = { status: 422, title: 'Confira os campos', detail: 'Corrija.', errors: [{ field, code }] }
    return (route: Route) =>
      route.fulfill({ status: 422, contentType: 'application/problem+json', body: JSON.stringify(problem) })
  }

  private answerTooManyPasswords(route: Route, waitInSeconds: number) {
    const problem: Problem = { status: 429, title: 'Muitas tentativas', detail: 'Espere.', errors: [] }
    const headers = { 'Retry-After': `${waitInSeconds}` }
    return route.fulfill({ status: 429, headers, contentType: 'application/problem+json', body: JSON.stringify(problem) })
  }

  /** A senha da conta aberta, que o teste registrou com registerAccount. */
  private findOpenPassword(): string | undefined {
    return [...this.accounts.values()].find(({ session }) => session.accountId === this.session?.accountId)?.password
  }

  /** Quem muda o próprio papel já sai da Administração no pedido seguinte. */
  private changeOwnOrOtherRole(account: ListedAccount, role: ListedAccount['role']) {
    this.changeRoleElsewhere(account.id, role)
    if (this.session?.accountId !== account.id) return
    this.session = { ...this.session, administrator: role === 'ADMINISTRATOR', reviewer: role === 'REVIEWER' }
  }

  /** Responde 401 sem conta aberta, e 404 sem o papel e para conta desconhecida. */
  private async findAccountToChange(route: Route): Promise<ListedAccount | undefined> {
    const id = new URL(route.request().url()).pathname.split('/')[4]
    const account = this.listedAccounts.find((listed) => listed.id === id)
    if (this.session?.administrator && account) return account
    await (this.session
      ? this.answerProblem(route, 404, 'Not Found')
      : this.answerProblem(route, 401, 'Nenhuma conta aberta'))
    return undefined
  }

  private toAccountRole(account: ListedAccount): AccountRole {
    const { id, name, email, role, emailConfirmed } = account
    const lastRoleChange = this.roleChanges.get(id)?.at(-1) ?? null
    return { id, name, email, role, emailConfirmed, lastRoleChange, onlyAdministrator: this.isOnlyAdministrator(account) }
  }

  private isOnlyAdministrator({ id, role }: ListedAccount): boolean {
    return role === 'ADMINISTRATOR' && !this.listedAccounts.some((other) => other.id !== id && other.role === role)
  }

  private async receiveSignUp(route: Route) {
    this.receivedSignUps.push(route.request().postDataJSON())
    this.receivedHeaders.push(route.request().headers())
    if (await this.isOutOfReach(route)) return
    await this.answerSignUp(route)
  }

  private async receiveSignIn(route: Route) {
    this.receivedSignIns.push(route.request().postDataJSON())
    this.receivedHeaders.push(route.request().headers())
    if (await this.isOutOfReach(route)) return
    await this.answerSignIn(route)
  }

  private async receiveSignOut(route: Route) {
    this.receivedSignOuts.push(route.request().headers())
    if (await this.isOutOfReach(route)) return
    await this.answerSignOut(route)
  }

  private async receiveConfirmationDetails(route: Route) {
    const code = this.receiveConfirmationRequest(route)
    if (await this.isOutOfReach(route)) return
    const details = this.confirmationLinks.get(code)
    await (details ? route.fulfill({ json: details }) : this.answerGone(route))
  }

  private async receiveConfirmation(route: Route) {
    this.receiveConfirmationRequest(route)
    if (await this.isOutOfReach(route)) return
    await this.answerConfirmation(route)
  }

  private receiveConfirmationRequest(route: Route): string {
    const body = route.request().postDataJSON() as { code: string }
    this.receivedConfirmationRequests.push({ url: route.request().url(), body })
    this.receivedHeaders.push(route.request().headers())
    return body.code
  }

  private async receiveConfirmationEmailRequest(route: Route) {
    this.receivedConfirmationEmailRequests.push(route.request().headers())
    if (await this.isOutOfReach(route)) return
    await this.answerConfirmationEmailRequest(route)
  }

  /** Como a API: sem conta aberta, 401; com o e-mail já confirmado, 409; senão, aceita. */
  private requestConfirmationEmail(route: Route) {
    if (!this.session) return this.answerProblem(route, 401, 'Nenhuma conta aberta')
    if (this.session.emailConfirmed) return this.answerProblem(route, 409, 'E-mail já confirmado')
    return route.fulfill({ status: 202 })
  }

  private answerProblem(route: Route, status: number, title: string) {
    const problem: Problem = { status, title, detail: title, errors: [] }
    return route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify(problem) })
  }

  /** Gasta o link e confirma a conta, sem abrir sessão. */
  private async confirmEmail(route: Route) {
    const { code } = route.request().postDataJSON() as { code: string }
    const details = this.confirmationLinks.get(code)
    if (!details) return this.answerGone(route)
    this.confirmationLinks.delete(code)
    if (this.session?.accountEmail === details.accountEmail) this.confirmElsewhere()
    await route.fulfill({ status: 204 })
  }

  private answerGone(route: Route) {
    return route.fulfill({ status: 410, contentType: 'application/problem+json', body: JSON.stringify(GONE) })
  }

  private async createAccount(route: Route, released = Promise.resolve()) {
    const { name, email } = route.request().postDataJSON() as CreateAccountRequest
    const session = {
      accountId: randomUUID(),
      accountName: name.trim(),
      accountEmail: email,
      emailConfirmed: false,
      administrator: false,
      reviewer: false,
    }
    this.session = session
    await released
    await route.fulfill({ status: 201, json: session })
  }

  /** Toda recusa é igual e não mexe na conta que já estava aberta. */
  private async signIn(route: Route, released = Promise.resolve()) {
    const session = this.findAccount(route)
    if (!session) {
      const problem: Problem = { status: 401, title: 'Recusado', detail: 'Não confere.', errors: [] }
      return route.fulfill({ status: 401, contentType: 'application/problem+json', body: JSON.stringify(problem) })
    }
    this.session = session
    await released
    await route.fulfill({ status: 201, json: session })
  }

  private findAccount(route: Route): Session | undefined {
    const { email, password } = route.request().postDataJSON() as SignInRequest
    const account = this.accounts.get(email.trim().toLowerCase())
    return account?.password === password ? account.session : undefined
  }

  private async closeAccount(route: Route, released = Promise.resolve()) {
    this.endSession()
    await released
    await route.fulfill({ status: 204 })
  }

  private async answerSession(route: Route) {
    if (await this.isOutOfReach(route)) return
    const session = this.session
    await this.readReleased
    await (session ? route.fulfill({ json: session }) : route.fulfill({ status: 204 }))
  }

  private async isOutOfReach(route: Route): Promise<boolean> {
    if (this.isOffline) {
      await route.abort('internetdisconnected')
      return true
    }
    if (!this.isDown) return false
    await route.fulfill({
      status: 503,
      contentType: 'text/plain; charset=utf-8',
      body: 'A Jandaira está fora do ar no momento. Tente de novo em alguns minutos.',
    })
    return true
  }
}

/** Roda no navegador, antes do site. As páginas em branco não têm armazenamento. */
function saveMarkIfMissing(key: string) {
  if (!location.protocol.startsWith('http')) return
  if (localStorage.getItem(key) === null) localStorage.setItem(key, `${Date.now()}`)
}

/** Como a API compara: sem acento e em minúsculas. */
function toSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

/** Uma promessa que só termina quando a função devolvida com ela é chamada. */
function createGate(): { released: Promise<void>; release: () => void } {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  return { released, release }
}
