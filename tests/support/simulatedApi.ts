import type { Page, Route } from '@playwright/test'
import type { CreateAccountRequest, Session } from '../../src/api/accounts'
import type { components } from '../../src/api/schema'

type Problem = components['schemas']['Problem']

/** Faz o papel da API nos testes, com os tipos gerados do OpenAPI. A CI não tem a API real. */
export class SimulatedApi {
  readonly receivedSignUps: CreateAccountRequest[] = []
  readonly receivedHeaders: Record<string, string>[] = []
  private session: Session | null = null
  private answerSignUp: (route: Route) => Promise<void> = (route) => this.createAccount(route)
  private isDown = false
  private isOffline = false

  private constructor(private readonly page: Page) {}

  static async start(page: Page): Promise<SimulatedApi> {
    const api = new SimulatedApi(page)
    await page.route('**/api/v1/session', (route) => api.answerSession(route))
    await page.route('**/api/v1/accounts', (route) => api.receiveSignUp(route))
    return api
  }

  openAccount(accountName: string) {
    this.session = { accountName }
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
    await this.page.context().setOffline(isOffline)
  }

  /** Recusa os cadastros, como a API faz com um e-mail que já tem conta ou um campo ruim. */
  refuseSignUps(status: 409 | 422, errors: Problem['errors']) {
    const problem: Problem = { status, title: 'Recusado', detail: 'Corrija os campos.', errors }
    this.answerSignUp = (route) =>
      route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify(problem) })
  }

  /** Segura as respostas até a função devolvida ser chamada. */
  holdSignUps(): () => void {
    let release = () => {}
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    this.answerSignUp = async (route) => {
      await released
      await this.createAccount(route)
    }
    return release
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

  private async createAccount(route: Route) {
    const { name } = route.request().postDataJSON() as CreateAccountRequest
    this.openAccount(name.trim())
    await route.fulfill({ status: 201, json: this.session })
  }

  private async answerSession(route: Route) {
    if (await this.isOutOfReach(route)) return
    await (this.session ? route.fulfill({ json: this.session }) : route.fulfill({ status: 204 }))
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
