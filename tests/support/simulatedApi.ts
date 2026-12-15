import { randomUUID } from 'node:crypto'
import type { BrowserContext, Route } from '@playwright/test'
import type { CreateAccountRequest, Session, SignInRequest } from '../../src/api/accounts'
import type { components } from '../../src/api/schema'

type Problem = components['schemas']['Problem']

/** Faz o papel da API em todas as abas do navegador, com os tipos gerados do OpenAPI. A CI não tem a API real. */
export class SimulatedApi {
  readonly receivedSignUps: CreateAccountRequest[] = []
  readonly receivedHeaders: Record<string, string>[] = []
  readonly receivedSignIns: SignInRequest[] = []
  readonly receivedSignOuts: Record<string, string>[] = []
  private readonly accounts = new Map<string, { password: string; session: Session }>()
  private session: Session | null = null
  private answerSignUp: (route: Route) => Promise<void> = (route) => this.createAccount(route)
  private answerSignIn: (route: Route) => Promise<void> = (route) => this.signIn(route)
  private answerSignOut: (route: Route) => Promise<void> = (route) => this.closeAccount(route)
  private readReleased = Promise.resolve()
  private isDown = false
  private isOffline = false

  private constructor(private readonly context: BrowserContext) {}

  static async start(context: BrowserContext): Promise<SimulatedApi> {
    const api = new SimulatedApi(context)
    await context.route('**/api/v1/session', (route) => {
      const method = route.request().method()
      if (method === 'DELETE') return api.receiveSignOut(route)
      return method === 'POST' ? api.receiveSignIn(route) : api.answerSession(route)
    })
    await context.route('**/api/v1/accounts', (route) => api.receiveSignUp(route))
    return api
  }

  /** O mesmo nome é a mesma conta, a não ser que o teste dê outro identificador. */
  openAccount(accountName: string, accountId = accountName) {
    this.session = { accountId, accountName }
  }

  /** A conta existe, mas não está aberta. */
  registerAccount(email: string, password: string, accountName: string, accountId = accountName) {
    this.accounts.set(email, { password, session: { accountId, accountName } })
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

  /** A sessão é encerrada, mas a conexão cai antes de a resposta chegar. */
  loseSignOutAnswers() {
    this.answerSignOut = async (route) => {
      this.endSession()
      await route.abort('connectionreset')
    }
  }

  neverAnswerSignOuts() {
    this.answerSignOut = () => new Promise(() => {})
  }

  neverAnswerSignUps() {
    this.answerSignUp = () => new Promise(() => {})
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

  private async createAccount(route: Route, released = Promise.resolve()) {
    const { name } = route.request().postDataJSON() as CreateAccountRequest
    const session = { accountId: randomUUID(), accountName: name.trim() }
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

  private async closeAccount(route: Route) {
    this.endSession()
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

/** Uma promessa que só termina quando a função devolvida com ela é chamada. */
function createGate(): { released: Promise<void>; release: () => void } {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  return { released, release }
}
