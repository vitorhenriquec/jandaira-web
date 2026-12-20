import { expect, type Page, test } from '@playwright/test'
import type { ListedAccount } from '../src/api/accounts'
import { SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const USERS = '/administracao/usuarios'
const ELISA = `${USERS}/elisa/papel`
const CARLA = `${USERS}/carla/papel`
const NOT_FOUND = 'Página não encontrada | Jandaira'
const CHANGED = 'Outra pessoa já mudou o papel desta conta. Nada foi trocado.'
const GAVE = 'Pronto. Élisa Nunes agora tem o papel de Revisor. A mudança já vale.'
const TOOK = 'Pronto. Élisa Nunes não tem mais o papel de Revisor. A mudança já vale.'
const OFFLINE = 'Sem internet, não dá para mudar o papel. Tente de novo quando a internet voltar.'
const SERVER = 'Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.'

const main = (page: Page) => page.getByRole('main')
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const none = (page: Page) => page.getByRole('radio', { name: 'Sem papel' })
const reviewer = (page: Page) => page.getByRole('radio', { name: 'Revisor' })
const give = (page: Page) => page.getByRole('button', { name: 'Dar o papel de Revisor' })
const take = (page: Page) => page.getByRole('button', { name: 'Tirar o papel de Revisor' })
const effects = (page: Page) => page.getByRole('heading', { name: 'O que vai mudar na hora' })
const undo = (page: Page) => page.getByRole('button', { name: 'Desfazer' })
const tryAgain = (page: Page) => page.getByRole('button', { name: 'Tentar de novo' })
const back = (page: Page) => page.getByRole('link', { name: 'Voltar para Usuários' })
const item = (page: Page, name: string) => main(page).locator('.list > li').filter({ hasText: name })
const roleIn = (page: Page, name: string) => item(page, name).locator('.role')
const filter = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Quais contas mostrar' }).getByRole('button', { name })
const count = (page: Page) => main(page).locator('.list-count')

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

const account = (id: string, name: string, others: Partial<ListedAccount> = {}): ListedAccount => ({
  id,
  name,
  email: `${id}@exemplo.com`,
  role: null,
  emailConfirmed: true,
  ...others,
})

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
  api.registerAccount('vitor@exemplo.com', PASSWORD, 'Vitor', 'vitor', { administrator: true })
  api.openAccount('Vitor', 'vitor', { administrator: true })
  api.addListedAccounts(
    account('vitor', 'Vitor', { role: 'ADMINISTRATOR' }),
    account('carla', 'Carla Dias', { role: 'REVIEWER' }),
    account('davi', 'Davi Rocha', { emailConfirmed: false }),
    account('elisa', 'Élisa Nunes'),
  )
})

/** Dá o papel a Élisa pela tela e espera a mensagem na lista. */
async function giveToElisa(page: Page, query = '') {
  await page.goto(ELISA + query)
  await reviewer(page).check()
  await give(page).click()
  await expect(page.getByText(GAVE)).toBeFocused()
}

test.describe('E01-REQ-25: opening the screen', () => {
  test('only confirmed accounts without the administrator role have "Mudar papel", with the name', async ({ page }) => {
    await page.goto(USERS)

    await expect(main(page).locator('.list').getByRole('link')).toHaveText([
      'Mudar papel de Carla Dias',
      'Mudar papel de Élisa Nunes',
    ])
    await expect(item(page, 'Davi Rocha')).toContainText('Ainda não confirmou o e-mail, então não pode ter papel.')

    await page.getByRole('link', { name: 'Mudar papel de Élisa Nunes' }).click()

    await expect(page).toHaveURL(ELISA)
    await expect(page).toHaveTitle('Mudar papel | Jandaira')
    await expect(title(page)).toBeFocused()
  })

  test('shows the account and its role, without the action', async ({ page }) => {
    await page.goto(CARLA)

    await expect(main(page)).toContainText('Carla Dias')
    await expect(main(page)).toContainText('carla@exemplo.com')
    const options = page.getByRole('group', { name: 'Qual é o papel desta conta?' }).getByRole('radio')
    await expect(options).toHaveCount(2)
    await expect(options.nth(0)).toHaveAccessibleName('Sem papel')
    await expect(options.nth(0)).toHaveAccessibleDescription('Escreve e publica as próprias aulas.')
    await expect(options.nth(1)).toHaveAccessibleName('Revisor (papel atual)')
    await expect(options.nth(1)).toHaveAccessibleDescription('Também dá parecer em aulas de que não participa.')
    await expect(options.nth(1)).toBeChecked()
    await expect(effects(page)).toHaveCount(0)
    await expect(main(page).getByRole('button')).toHaveCount(0)
  })

  test('E01-REQ-27: an account without the e-mail confirmed shows why, without options', async ({ page }) => {
    await page.goto(`${USERS}/davi/papel`)

    await expect(main(page)).toContainText('Davi Rocha')
    await expect(main(page)).toContainText('davi@exemplo.com')
    await expect(main(page)).toContainText('Ainda não confirmou o e-mail, então não pode ter papel.')
    await expect(page.getByRole('radio')).toHaveCount(0)
    await expect(main(page).getByRole('button')).toHaveCount(0)
  })

  test('an unknown account and the one of an administrator are not found', async ({ page }) => {
    for (const id of ['ninguem', 'vitor', 'a%2Fb']) {
      await page.goto(`${USERS}/${id}/papel`)
      await expect(page).toHaveTitle(NOT_FOUND)
      await expect(main(page)).toBeFocused()
    }
  })

  test('from "not found", the next page has the focus on its title', async ({ page }) => {
    await page.goto(`${USERS}/ninguem/papel`)
    await expect(main(page)).toBeFocused()

    await page.getByRole('link', { name: 'Voltar para o início' }).click()

    await expect(page).toHaveURL('/')
    await expect(title(page)).toBeFocused()
  })

  test('going back from "not found" to the list shows the list, with the focus on the title', async ({ page }) => {
    await page.goto(USERS)
    const link = page.getByRole('link', { name: 'Mudar papel de Élisa Nunes' })
    await expect(link).toBeVisible()
    api.changeRoleElsewhere('elisa', 'ADMINISTRATOR')
    await link.click()
    await expect(page).toHaveTitle(NOT_FOUND)
    await expect(main(page)).toBeFocused()

    await page.goBack()

    await expect(page).toHaveTitle('Usuários | Jandaira')
    await expect(title(page)).toBeFocused()
    await expect(roleIn(page, 'Élisa Nunes')).toHaveText('Administrador')
  })

  test('for an account without the administrator role, the page does not exist', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto(ELISA)
    await expect(page).toHaveTitle(NOT_FOUND)
  })

  test('without a session, leads to "Entrar" and back to the same address', async ({ page }) => {
    api.endSession()
    await page.goto(`${ELISA}?busca=elisa`)
    await expect(page).toHaveURL(/\/entrar\?voltar=/)

    await page.getByLabel('Seu e-mail').fill('vitor@exemplo.com')
    await page.getByLabel('Sua senha').fill(PASSWORD)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()

    await expect(page).toHaveURL(`${ELISA}?busca=elisa`)
    await expect(none(page)).toBeChecked()
  })

  test('signing out with the screen open leads to "Você saiu"', async ({ page }) => {
    await page.goto(ELISA)
    await expect(none(page)).toBeChecked()
    await page.getByRole('button', { name: 'Sair', exact: true }).click()
    await expect(page).toHaveURL('/voce-saiu')
  })
})

test.describe('E01-REQ-25: choosing', () => {
  test('another role shows what will change and the action, and the current one hides them', async ({ page }) => {
    await page.goto(ELISA)
    await reviewer(page).check()

    await expect(effects(page)).toBeVisible()
    await expect(main(page)).toContainText('Passa a ver as aulas em revisão, sem o nome de quem escreveu.')
    await expect(main(page)).toContainText('Nunca revisa uma aula de que participa.')
    await expect(give(page)).toBeVisible()

    await none(page).check()
    await expect(effects(page)).toHaveCount(0)
    await expect(give(page)).toHaveCount(0)

    await page.goto(CARLA)
    await none(page).check()
    await expect(main(page)).toContainText('Deixa de ver as aulas em revisão.')
    await expect(main(page)).toContainText('Os pareceres que já deu continuam valendo.')
    await expect(take(page)).toBeVisible()
  })

  test('only with the keyboard: arrows choose, and Enter on the current role sends nothing', async ({ page }) => {
    await page.goto(ELISA)
    await none(page).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    await expect(reviewer(page)).toBeChecked()
    expect(api.receivedRoleChanges).toEqual([])

    await page.keyboard.press('Enter')

    await expect(page.getByText(GAVE)).toBeFocused()
    expect(api.receivedRoleChanges).toHaveLength(1)
  })

  test('"Voltar para Usuários" changes nothing and keeps the place in the list', async ({ page }) => {
    await page.goto(`${ELISA}?busca=elisa&ordem=nome-za`)
    await reviewer(page).check()
    await back(page).click()

    await expect(page).toHaveURL(`${USERS}?busca=elisa&ordem=nome-za`)
    await expect(title(page)).toBeFocused()
    await expect(roleIn(page, 'Élisa Nunes')).toHaveCount(0)
    expect(api.receivedRoleChanges).toEqual([])
  })
})

/** Com o relógio parado, a pausa da digitação não acaba: a busca só pode vir do link. */
async function stopClock(page: Page) {
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 60_000)
}

test.describe('E01-REQ-25: tapping "Mudar papel" before the typed search reaches the address', () => {
  const typed = `${USERS}?busca=nunes&ordem=nome-za&itens=10`

  test.beforeEach(async ({ page }) => {
    const people = Array.from({ length: 12 }, (_, index) => account(`p${index}`, `Aluna ${index}`))
    api.addListedAccounts(...people)
    await page.goto(`${USERS}?ordem=nome-za&itens=10`)
    const link = page.getByRole('link', { name: 'Mudar papel de Élisa Nunes' })
    await expect(link).toBeVisible()
    await stopClock(page)
    await page.getByLabel('Procurar pelo nome ou e-mail').fill('  nunes ')
    await link.click()
    await expect(page).toHaveURL(`${ELISA}?busca=nunes&ordem=nome-za&itens=10`)
  })

  test('"Voltar para Usuários" brings the search', async ({ page }) => {
    await back(page).click()

    await expect(page).toHaveURL(typed)
    await expect(page.getByLabel('Procurar pelo nome ou e-mail')).toHaveValue('nunes')
    await expect(count(page)).toHaveText('1 conta')
  })

  test('saving brings the search', async ({ page }) => {
    await reviewer(page).check()
    await give(page).click()

    await expect(page.getByText(GAVE)).toBeFocused()
    await expect(page).toHaveURL(typed)
    await expect(count(page)).toHaveText('1 conta')
  })
})

test.describe('E01-REQ-25: from another page of the list', () => {
  test('a typed search goes back to the first page, and spaces alone keep the page', async ({ page }) => {
    api.addListedAccounts(...Array.from({ length: 45 }, (_, index) => account(`p${index}`, `Pessoa ${index + 10}`)))
    await page.goto(`${USERS}?pagina=2`)
    const link = page.getByRole('link', { name: 'Mudar papel de Pessoa 30' })
    const address = `${USERS}/p20/papel`
    await expect(link).toHaveAttribute('href', `${address}?pagina=2`)

    await stopClock(page)
    const search = page.getByLabel('Procurar pelo nome ou e-mail')
    await search.fill(' ')
    await expect(link).toHaveAttribute('href', `${address}?pagina=2`)
    await search.fill('pessoa 30')
    await expect(link).toHaveAttribute('href', `${address}?busca=pessoa+30`)
  })
})

test.describe('E01-REQ-25: after saving', () => {
  test('goes back to the same search and page, with "Pronto" focused, and "Desfazer"', async ({ page }) => {
    const people = Array.from({ length: 45 }, (_, index) => account(`p${index}`, `Pessoa ${`${index}`.padStart(2, '0')}`))
    api.addListedAccounts(...people)
    await page.goto(`${USERS}?busca=pessoa&pagina=2`)
    await page.getByRole('link', { name: 'Mudar papel de Pessoa 25' }).click()
    await expect(page).toHaveURL(`${USERS}/p25/papel?busca=pessoa&pagina=2`)
    await reviewer(page).check()
    await give(page).click()

    const message = page.getByText('Pronto. Pessoa 25 agora tem o papel de Revisor. A mudança já vale.')
    await expect(message).toBeFocused()
    await expect(message).toBeInViewport()
    await expect(page).toHaveURL(`${USERS}?busca=pessoa&pagina=2`)
    await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 40')
    await expect(roleIn(page, 'Pessoa 25')).toHaveText('Revisor')
    await page.keyboard.press('Tab')
    await expect(undo(page)).toBeFocused()
    expect(api.receivedRoleChanges).toEqual([{ id: 'p25', role: 'REVIEWER', lastRoleChange: null }])
    expect(api.receivedHeaders.at(-1)?.['x-jandaira-request']).toBe('1')
  })

  test('undoing who gained the role takes it, says so and offers no other "Desfazer"', async ({ page }) => {
    await giveToElisa(page)
    await expect(roleIn(page, 'Élisa Nunes')).toHaveText('Revisor')

    await undo(page).click()

    await expect(page.getByText(TOOK)).toBeFocused()
    await expect(undo(page)).toHaveCount(0)
    await expect(roleIn(page, 'Élisa Nunes')).toHaveCount(0)
    expect(api.receivedRoleChanges).toHaveLength(2)
    expect(api.receivedRoleChanges[1]).toMatchObject({ id: 'elisa', role: null, lastRoleChange: expect.any(String) })
  })

  test('undoing who lost the role gives it back', async ({ page }) => {
    await page.goto(CARLA)
    await none(page).check()
    await take(page).click()
    await expect(page.getByText('Pronto. Carla Dias não tem mais o papel de Revisor. A mudança já vale.')).toBeFocused()
    await expect(roleIn(page, 'Carla Dias')).toHaveCount(0)

    await undo(page).click()

    await expect(page.getByText('Pronto. Carla Dias agora tem o papel de Revisor. A mudança já vale.')).toBeFocused()
    await expect(undo(page)).toHaveCount(0)
    await expect(roleIn(page, 'Carla Dias')).toHaveText('Revisor')
  })

  test('the search and the order keep the message, and another role in the filter takes it away', async ({ page }) => {
    await giveToElisa(page)
    await page.getByLabel('Procurar pelo nome ou e-mail').fill('a')
    await expect(page).toHaveURL(`${USERS}?busca=a`)
    await page.getByLabel('Ordenar por').selectOption('nome-za')
    await expect(page).toHaveURL(`${USERS}?busca=a&ordem=nome-za`)
    await expect(page.getByText(GAVE)).toBeVisible()

    await filter(page, 'Revisores').click()
    await expect(page.getByText(GAVE)).toHaveCount(0)
    await expect(undo(page)).toHaveCount(0)

    await filter(page, 'Todos').click()
    await expect(count(page)).toHaveText('4 contas')
    await expect(page.getByText(GAVE)).toHaveCount(0)
  })

  test('reloading, leaving and opening "Mudar papel" take the message away', async ({ page }) => {
    const leave: (() => Promise<void>)[] = [
      async () => void (await page.reload()),
      async () => {
        await page.getByRole('navigation', { name: 'Trilha' }).getByRole('link').click()
        await expect(title(page)).toHaveText('Administração')
        await page.goBack()
      },
      async () => {
        await page.getByRole('link', { name: 'Mudar papel de Carla Dias' }).click()
        await expect(reviewer(page)).toBeChecked()
        await back(page).click()
      },
    ]
    for (const action of leave) {
      await giveToElisa(page)
      await action()
      await expect(page).toHaveURL(USERS)
      await expect(count(page)).toHaveText('4 contas')
      await expect(page.getByText(GAVE)).toHaveCount(0)
      api.changeRoleElsewhere('elisa', null)
    }
  })

  test('signing out takes the message with the name away', async ({ page }) => {
    await giveToElisa(page)
    await page.getByRole('button', { name: 'Sair', exact: true }).click()
    await expect(page).toHaveURL('/voce-saiu')
    await expect(page.getByText('Élisa Nunes')).toHaveCount(0)
  })

  test('a page that forgets the account before freezing does not bring the message back', async ({ page }) => {
    await giveToElisa(page)
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    })
    await expect(count(page)).toHaveText('4 contas')
    await expect(page.getByText(GAVE)).toHaveCount(0)
  })
})

test.describe('when someone else already changed the role', () => {
  test('says so with the focus, reads the role again and keeps the choice', async ({ page }) => {
    await page.goto(CARLA)
    await none(page).check()
    // Outra pessoa tirou e deu de novo: o papel é o mesmo, mas a tela está velha.
    api.changeRoleElsewhere('carla', null)
    api.changeRoleElsewhere('carla', 'REVIEWER')
    await take(page).click()

    await expect(page.getByText(CHANGED)).toBeFocused()
    await expect(none(page)).toBeChecked()
    await expect(reviewer(page)).toHaveAccessibleName('Revisor (papel atual)')
    await take(page).click()

    await expect(page.getByText('Pronto. Carla Dias não tem mais o papel de Revisor.')).toBeFocused()
  })

  test('without the action if the choice is already the role', async ({ page }) => {
    await page.goto(ELISA)
    await reviewer(page).check()
    api.changeRoleElsewhere('elisa', 'REVIEWER')
    await give(page).click()

    await expect(page.getByText(CHANGED)).toBeFocused()
    await expect(reviewer(page)).toHaveAccessibleName('Revisor (papel atual)')
    await expect(reviewer(page)).toBeChecked()
    await expect(give(page)).toHaveCount(0)
    await expect(page).toHaveURL(ELISA)
  })

  test('if the role is not read again, the notice stays, with "Tentar de novo"', async ({ page }) => {
    await page.goto(ELISA)
    await reviewer(page).check()
    api.changeRoleElsewhere('elisa', 'REVIEWER')
    api.loseNextAccountRead()
    await give(page).click()

    await expect(tryAgain(page)).toBeVisible()
    await expect(page.getByText(CHANGED)).toBeFocused()
    await expect(give(page)).toHaveCount(0)
    await tryAgain(page).click()

    await expect(reviewer(page)).toHaveAccessibleName('Revisor (papel atual)')
    await expect(reviewer(page)).toBeChecked()
    await expect(page.getByText(CHANGED)).toBeVisible()
    await expect(tryAgain(page)).toHaveCount(0)
  })

  test('if the account is now an administrator, it is not found', async ({ page }) => {
    await page.goto(ELISA)
    await reviewer(page).check()
    api.changeRoleElsewhere('elisa', 'ADMINISTRATOR')
    await give(page).click()

    await expect(page).toHaveTitle(NOT_FOUND)
    await expect(main(page)).toBeFocused()
  })

  test('"Desfazer" gives place to the notice, and the list is updated', async ({ page }) => {
    await giveToElisa(page)
    await expect(roleIn(page, 'Élisa Nunes')).toHaveText('Revisor')
    api.changeRoleElsewhere('elisa', null)
    await undo(page).click()

    await expect(page.getByText(CHANGED)).toBeFocused()
    await expect(page.getByText(GAVE)).toHaveCount(0)
    await expect(undo(page)).toHaveCount(0)
    await expect(roleIn(page, 'Élisa Nunes')).toHaveCount(0)
  })
})

test.describe('failures', () => {
  const failures = [
    { reason: 'without internet', text: OFFLINE, start: () => api.setOffline(true), end: () => api.setOffline(false) },
    { reason: 'with the server down', text: SERVER, start: () => api.goDown(), end: () => api.comeBack() },
  ]
  for (const { reason, text, start, end } of failures) {
    test(`saving ${reason} says so, keeps the choice and can be sent again`, async ({ page }) => {
      await page.goto(ELISA)
      await reviewer(page).check()
      await start()
      await give(page).click()

      await expect(main(page).getByRole('alert').getByText(text)).toBeVisible()
      await expect(reviewer(page)).toBeChecked()
      await expect(page).toHaveURL(ELISA)

      await end()
      await give(page).click()
      await expect(page.getByText(GAVE)).toBeFocused()
    })

    test(`"Desfazer" ${reason} says so and can be tried again`, async ({ page }) => {
      await giveToElisa(page)
      await expect(count(page)).toHaveText('4 contas')
      await start()
      await undo(page).click()

      await expect(main(page).getByRole('alert').getByText(text)).toBeVisible()
      await expect(page.getByText(GAVE)).toBeVisible()

      await end()
      await undo(page).click()
      await expect(page.getByText(TOOK)).toBeFocused()
    })

    test(`opening ${reason} says so, and "Tentar de novo" opens it`, async ({ page }) => {
      await page.goto(USERS)
      const link = page.getByRole('link', { name: 'Mudar papel de Élisa Nunes' })
      await expect(link).toBeVisible()
      await start()
      await link.click()

      await expect(main(page).getByRole('alert').getByText(text)).toBeVisible()
      await end()
      await tryAgain(page).click()

      await expect(none(page)).toBeChecked()
      await expect(tryAgain(page)).toHaveCount(0)
    })
  }

  test('a session that ended leads to "Entrar", from saving and from "Desfazer"', async ({ page }) => {
    await page.goto(ELISA)
    await reviewer(page).check()
    api.endSession()
    await give(page).click()
    await expect(page).toHaveURL(/\/entrar\?voltar=.*papel$/)

    api.openAccount('Vitor', 'vitor', { administrator: true })
    await giveToElisa(page)
    // A lista já respondeu: quem descobre o fim da sessão é "Desfazer".
    await expect(count(page)).toHaveText('4 contas')
    api.endSession()
    await undo(page).click()
    await expect(page).toHaveURL(/\/entrar\?voltar=.*usuarios$/)
  })
})

test.describe('answers that arrive late', () => {
  test('a second tap while saving sends nothing', async ({ page }) => {
    await page.goto(ELISA)
    await reviewer(page).check()
    const release = api.delayRoleAnswers()
    await give(page).click()
    await expect(give(page)).toHaveAttribute('aria-disabled', 'true')
    await give(page).click({ force: true })
    release()

    await expect(page.getByText(GAVE)).toBeFocused()
    expect(api.receivedRoleChanges).toHaveLength(1)
  })

  test('after leaving the screen, the change counts, without moving the person nor a message', async ({ page }) => {
    await page.goto(ELISA)
    await reviewer(page).check()
    const release = api.delayRoleAnswers()
    await give(page).click()
    await page.getByRole('link', { name: 'Administração' }).click()
    await expect(title(page)).toHaveText('Administração')
    release()
    await page.waitForTimeout(300)

    await expect(page).toHaveURL('/administracao')
    await main(page).getByRole('link', { name: 'Usuários' }).click()
    await expect(roleIn(page, 'Élisa Nunes')).toHaveText('Revisor')
    await expect(page.getByText(GAVE)).toHaveCount(0)
  })

  test('after "Voltar para Usuários", no message appears in the list', async ({ page }) => {
    await page.goto(ELISA)
    await reviewer(page).check()
    const release = api.delayRoleAnswers()
    await give(page).click()
    await back(page).click()
    await expect(count(page)).toHaveText('4 contas')
    release()
    await page.waitForTimeout(300)

    await expect(page.getByText(GAVE)).toHaveCount(0)
    await expect(title(page)).toBeFocused()
  })

  test('"Desfazer" answered after another filter shows no message, and the list is right', async ({ page }) => {
    await giveToElisa(page)
    const release = api.delayRoleAnswers()
    await undo(page).click()
    await filter(page, 'Revisores').click()
    await expect(count(page)).toHaveText('1 conta')
    release()
    await page.waitForTimeout(300)

    await expect(page.getByText(TOOK)).toHaveCount(0)
    await expect(page.getByText(GAVE)).toHaveCount(0)
    await expect(filter(page, 'Revisores')).toBeFocused()
    await expect(count(page)).toHaveText('1 conta')
  })

  test('"Desfazer" answered in another page does not move the person', async ({ page }) => {
    await giveToElisa(page)
    const release = api.delayRoleAnswers()
    await undo(page).click()
    await page.getByRole('link', { name: 'Mudar papel de Carla Dias' }).click()
    await expect(reviewer(page)).toBeChecked()
    release()
    await page.waitForTimeout(300)

    await expect(page).toHaveURL(CARLA)
    await back(page).click()
    await expect(count(page)).toHaveText('4 contas')
    await expect(page.getByText(TOOK)).toHaveCount(0)
  })
})
