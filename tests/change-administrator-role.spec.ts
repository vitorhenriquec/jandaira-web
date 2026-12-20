import { expect, type Page, test } from '@playwright/test'
import type { ListedAccount } from '../src/api/accounts'
import { SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const USERS = '/administracao/usuarios'
const screenOf = (id: string) => `${USERS}/${id}/papel`
const NOT_FOUND = 'Página não encontrada | Jandaira'
const CHANGED = 'Outra pessoa já mudou o papel desta conta. Nada foi trocado.'
const ONLY =
  'Não dá para fazer esta mudança. Esta é a única conta com o papel de Administrador. Dê o papel a outra pessoa antes de tirar o desta.'
const EMPTY_PASSWORD = 'Escreva a sua senha para mudar o papel.'
const WRONG_PASSWORD = 'A senha não está certa. Nada foi mudado.'
const LEFT = 'Você não tem mais o papel de Administrador'

const main = (page: Page) => page.getByRole('main')
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const option = (page: Page, name: 'Sem papel' | 'Revisor' | 'Administrador') => page.getByRole('radio', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const giveAdministrator = (page: Page) => button(page, 'Dar o papel de Administrador')
const takeAdministrator = (page: Page) => button(page, 'Tirar o papel de Administrador')
const password = (page: Page) => page.getByLabel('Confirme a sua senha de administrador')
const effects = (page: Page) => main(page).locator('form li')
const undo = (page: Page) => button(page, 'Desfazer')
const count = (page: Page) => main(page).locator('.list-count')
const roleIn = (page: Page, name: string) =>
  main(page).locator('.list > li').filter({ hasText: name }).locator('.role')
const administration = (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Administração' })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

const account = (id: string, name: string, role: ListedAccount['role'] = null): ListedAccount => ({
  id,
  name,
  email: `${id}@exemplo.com`,
  role,
  emailConfirmed: true,
})

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
  api.registerAccount('vitor@exemplo.com', PASSWORD, 'Vitor', 'vitor', { administrator: true })
  api.openAccount('Vitor', 'vitor', { administrator: true })
  api.addListedAccounts(
    account('vitor', 'Vitor', 'ADMINISTRATOR'),
    account('rita', 'Rita Alves', 'ADMINISTRATOR'),
    account('carla', 'Carla Dias', 'REVIEWER'),
    account('elisa', 'Élisa Nunes'),
  )
})

/** Escolhe e escreve a senha, sem salvar. */
async function prepareChange(page: Page, id: string, role: Parameters<typeof option>[1], typed = PASSWORD) {
  await page.goto(screenOf(id))
  await option(page, role).check()
  await password(page).fill(typed)
}

const GAIN_REVIEWER = [
  'Passa a ver as aulas em revisão, sem o nome de quem escreveu.',
  'Nunca revisa uma aula de que participa.',
]
const LOSE_REVIEWER = ['Deixa de ver as aulas em revisão.', 'Os pareceres que já deu continuam valendo.']
const GAIN_ADMINISTRATOR = [
  'Passa a abrir a Administração: escolas, usuários e aulas removidas.',
  'Pode dar e tirar papéis, também o seu.',
  'Não pode mais escrever, adaptar nem revisar aulas.',
]
const LOSE_ADMINISTRATOR = ['Deixa de abrir a Administração.', 'Passa a poder escrever aulas.']

test.describe('E01-REQ-25: what the screen shows for each swap', () => {
  const swaps = [
    { id: 'elisa', to: 'Revisor', action: 'Dar o papel de Revisor', shown: GAIN_REVIEWER, asks: false },
    { id: 'elisa', to: 'Administrador', action: 'Dar o papel de Administrador', shown: GAIN_ADMINISTRATOR, asks: true },
    { id: 'carla', to: 'Sem papel', action: 'Tirar o papel de Revisor', shown: LOSE_REVIEWER, asks: false },
    {
      id: 'carla',
      to: 'Administrador',
      action: 'Dar o papel de Administrador',
      shown: [...LOSE_REVIEWER, ...GAIN_ADMINISTRATOR],
      asks: true,
    },
    { id: 'rita', to: 'Sem papel', action: 'Tirar o papel de Administrador', shown: LOSE_ADMINISTRATOR, asks: true },
    {
      id: 'rita',
      to: 'Revisor',
      action: 'Dar o papel de Revisor',
      shown: [...LOSE_ADMINISTRATOR, ...GAIN_REVIEWER],
      asks: true,
    },
  ] as const
  for (const { id, to, action, shown, asks } of swaps) {
    test(`${id} to "${to}"`, async ({ page }) => {
      await page.goto(screenOf(id))
      await option(page, to).check()

      await expect(effects(page)).toHaveText([...shown])
      await expect(main(page).locator('form button[type="submit"]')).toHaveText(action)
      await expect(password(page)).toHaveCount(asks ? 1 : 0)
    })
  }
})

test.describe('E01-REQ-25: giving and taking the role of administrator', () => {
  test('giving it shows what changes, asks for the password and offers no "Desfazer"', async ({ page }) => {
    await page.goto(screenOf('elisa'))
    await option(page, 'Administrador').check()

    await expect(effects(page)).toHaveText([
      'Passa a abrir a Administração: escolas, usuários e aulas removidas.',
      'Pode dar e tirar papéis, também o seu.',
      'Não pode mais escrever, adaptar nem revisar aulas.',
    ])
    await expect(password(page)).toHaveAttribute('autocomplete', 'current-password')
    await password(page).fill(PASSWORD)
    await giveAdministrator(page).click()

    const saved = 'Pronto. Élisa Nunes agora tem o papel de Administrador. A mudança já vale.'
    await expect(page.getByText(saved)).toBeFocused()
    await expect(page).toHaveURL(USERS)
    await expect(roleIn(page, 'Élisa Nunes')).toHaveText('Administrador')
    await expect(undo(page)).toHaveCount(0)
    expect(api.receivedRoleChanges).toEqual([
      { id: 'elisa', role: 'ADMINISTRATOR', lastRoleChange: null, password: PASSWORD },
    ])
  })

  test('taking it from someone else, from the list', async ({ page }) => {
    await page.goto(USERS)
    await page.getByRole('link', { name: 'Mudar papel de Rita Alves' }).click()
    await expect(option(page, 'Administrador')).toHaveAccessibleName('Administrador (papel atual)')
    await expect(password(page)).toHaveCount(0)
    await option(page, 'Sem papel').check()
    await expect(effects(page)).toHaveText(['Deixa de abrir a Administração.', 'Passa a poder escrever aulas.'])
    await password(page).fill(PASSWORD)
    await takeAdministrator(page).click()

    const saved = 'Pronto. Rita Alves não tem mais o papel de Administrador. A mudança já vale.'
    await expect(page.getByText(saved)).toBeFocused()
    await expect(undo(page)).toHaveCount(0)
    await expect(roleIn(page, 'Rita Alves')).toHaveCount(0)
  })

  test('changing it for the role of reviewer also has no "Desfazer"', async ({ page }) => {
    await prepareChange(page, 'rita', 'Revisor')
    await button(page, 'Dar o papel de Revisor').click()

    await expect(page.getByText('Pronto. Rita Alves agora tem o papel de Revisor. A mudança já vale.')).toBeFocused()
    await expect(undo(page)).toHaveCount(0)
  })

  test('giving, swapping and taking it go back to the same search and page each time', async ({ page }) => {
    const people = Array.from({ length: 45 }, (_, index) => account(`p${index}`, `Pessoa ${`${index}`.padStart(2, '0')}`))
    api.addListedAccounts(...people)
    const list = `${USERS}?busca=pessoa&pagina=2`
    const steps = [
      { to: 'Administrador', action: 'Dar o papel de Administrador', saved: 'agora tem o papel de Administrador' },
      { to: 'Revisor', action: 'Dar o papel de Revisor', saved: 'agora tem o papel de Revisor' },
      { to: 'Administrador', action: 'Dar o papel de Administrador', saved: 'agora tem o papel de Administrador' },
      { to: 'Sem papel', action: 'Tirar o papel de Administrador', saved: 'não tem mais o papel de Administrador' },
    ] as const
    await page.goto(list)
    for (const { to, action, saved } of steps) {
      await page.getByRole('link', { name: 'Mudar papel de Pessoa 25' }).click()
      await option(page, to).check()
      await password(page).fill(PASSWORD)
      await button(page, action).click()

      await expect(page.getByText(`Pronto. Pessoa 25 ${saved}. A mudança já vale.`)).toBeFocused()
      await expect(page).toHaveURL(list)
      await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 40')
      await expect(undo(page)).toHaveCount(0)
    }
  })

  test('the role of reviewer, alone, asks for no password', async ({ page }) => {
    await page.goto(screenOf('elisa'))
    await option(page, 'Revisor').check()
    await expect(password(page)).toHaveCount(0)
    await button(page, 'Dar o papel de Revisor').click()

    await expect(undo(page)).toBeVisible()
    expect(api.receivedRoleChanges).toEqual([{ id: 'elisa', role: 'REVIEWER', lastRoleChange: null }])
  })
})

test.describe('E01-REQ-25: the password', () => {
  test('empty, it says so in the field, and nothing is sent', async ({ page }) => {
    await page.goto(screenOf('elisa'))
    await option(page, 'Administrador').check()
    await giveAdministrator(page).click()

    await expect(password(page)).toBeFocused()
    await expect(password(page)).toHaveAccessibleDescription(EMPTY_PASSWORD)
    await expect(password(page)).toHaveAttribute('aria-invalid', 'true')
    expect(api.receivedRoleChanges).toEqual([])

    await password(page).fill('a')
    await expect(page.getByText(EMPTY_PASSWORD)).toHaveCount(0)
  })

  test('wrong, it says so in the field, keeps the choice and can be sent again', async ({ page }) => {
    await prepareChange(page, 'elisa', 'Administrador', 'errada')
    await page.keyboard.press('Enter')

    await expect(password(page)).toBeFocused()
    await expect(password(page)).toHaveAccessibleDescription(WRONG_PASSWORD)
    await expect(option(page, 'Administrador')).toBeChecked()
    await expect(page).toHaveURL(screenOf('elisa'))

    await password(page).fill(PASSWORD)
    await page.keyboard.press('Enter')
    await expect(page.getByText('Pronto. Élisa Nunes agora tem o papel de Administrador.')).toBeFocused()
  })

  test('after many errors, it says how long to wait, with the focus, every time', async ({ page }) => {
    api.limitPasswordChecks(550)
    await prepareChange(page, 'elisa', 'Administrador')
    const wait = page.getByText('Foram muitas tentativas. Espere 10 minutos e tente de novo.')
    for (let attempt = 0; attempt < 2; attempt++) {
      await giveAdministrator(page).click()
      await expect(wait).toBeFocused()
    }
    await expect(option(page, 'Administrador')).toBeChecked()
    await expect(page).toHaveURL(screenOf('elisa'))

    api.limitPasswordChecks(null)
    await giveAdministrator(page).click()
    await expect(page.getByText('Pronto. Élisa Nunes agora tem o papel de Administrador.')).toBeFocused()
  })

  test('choosing another option clears it, with its error', async ({ page }) => {
    await prepareChange(page, 'rita', 'Sem papel', 'errada')
    await takeAdministrator(page).click()
    await expect(page.getByText(WRONG_PASSWORD)).toBeVisible()

    await option(page, 'Revisor').check()

    await expect(password(page)).toHaveValue('')
    await expect(page.getByText(WRONG_PASSWORD)).toHaveCount(0)
  })

  test('the eye shows it, and sending hides it again', async ({ page }) => {
    await prepareChange(page, 'elisa', 'Administrador', 'errada')
    await button(page, 'Mostrar a senha').click()
    await expect(password(page)).toHaveAttribute('type', 'text')

    await giveAdministrator(page).click()

    await expect(page.getByText(WRONG_PASSWORD)).toBeVisible()
    await expect(password(page)).toHaveAttribute('type', 'password')
  })

  test('two taps at the same time send it only once', async ({ page }) => {
    await prepareChange(page, 'elisa', 'Administrador', 'errada')
    await giveAdministrator(page).evaluate((element: HTMLButtonElement) => {
      element.click()
      element.click()
    })

    await expect(page.getByText(WRONG_PASSWORD)).toBeVisible()
    expect(api.receivedRoleChanges).toHaveLength(1)
  })

  test('it stays out of the address, the history and the storage', async ({ page }) => {
    await prepareChange(page, 'elisa', 'Administrador')
    await giveAdministrator(page).click()
    await expect(count(page)).toHaveText('4 contas')

    const kept = await page.evaluate(() =>
      JSON.stringify([location.href, history.state, { ...localStorage }, { ...sessionStorage }]),
    )
    expect(kept).not.toContain(PASSWORD)
    expect(kept).not.toContain(encodeURIComponent(PASSWORD))
  })
})

test.describe('switching the option while saving does nothing, and the refusal is about the one that was sent', () => {
  /** Salva "Sem papel" em Rita e, antes da resposta, toca em "Revisor". */
  async function switchWhileSaving(page: Page, typed: string) {
    await prepareChange(page, 'rita', 'Sem papel', typed)
    const release = api.holdRoleChanges()
    await takeAdministrator(page).click()
    await expect(takeAdministrator(page)).toHaveAttribute('aria-disabled', 'true')
    await option(page, 'Revisor').click()
    await expect(option(page, 'Revisor')).toBeFocused()
    await expect(option(page, 'Sem papel')).toBeChecked()
    await expect(password(page)).toHaveValue(typed)
    release()
  }

  test('with the wrong password', async ({ page }) => {
    await switchWhileSaving(page, 'errada')

    await expect(password(page)).toBeFocused()
    await expect(password(page)).toHaveAccessibleDescription(WRONG_PASSWORD)
    await expect(option(page, 'Sem papel')).toBeChecked()
    await option(page, 'Revisor').check()
    await expect(page.getByText(WRONG_PASSWORD)).toHaveCount(0)
  })

  test('with too many attempts', async ({ page }) => {
    api.limitPasswordChecks(900)
    await switchWhileSaving(page, PASSWORD)

    await expect(page.getByText('Foram muitas tentativas. Espere 15 minutos e tente de novo.')).toBeFocused()
    await expect(option(page, 'Sem papel')).toBeChecked()
    await expect(takeAdministrator(page)).toBeVisible()
  })
})

test.describe('E01-REQ-28: the only administrator', () => {
  test('choosing another role says why not, without the action and without moving the focus', async ({ page }) => {
    api.changeRoleElsewhere('rita', null)
    await page.goto(screenOf('vitor'))
    for (const role of ['Sem papel', 'Revisor'] as const) {
      await option(page, role).check()
      await expect(main(page).getByRole('alert').getByText(ONLY)).toBeVisible()
      await expect(option(page, role)).toBeFocused()
      await expect(password(page)).toHaveCount(0)
      await expect(main(page).locator('form').getByRole('button')).toHaveCount(0)
      await expect(effects(page)).toHaveCount(0)
    }

    await page.keyboard.press('Enter')
    expect(api.receivedRoleChanges).toEqual([])
    await option(page, 'Administrador').check()
    await expect(page.getByText(ONLY)).toHaveCount(0)
  })

  test('refused on saving, it says why with the focus, once, and goes on refusing', async ({ page }) => {
    await prepareChange(page, 'vitor', 'Sem papel')
    api.changeRoleElsewhere('rita', null)
    await takeAdministrator(page).click()

    await expect(page.getByText(ONLY)).toBeFocused()
    await expect(page.getByText(ONLY)).toHaveCount(1)
    await expect(main(page).getByRole('alert').getByText(ONLY)).toHaveCount(0)
    await expect(takeAdministrator(page)).toHaveCount(0)
    await expect(password(page)).toHaveCount(0)

    await option(page, 'Revisor').check()
    await expect(page.getByText(ONLY)).toBeVisible()
    await expect(option(page, 'Revisor')).toBeFocused()

    await option(page, 'Administrador').check()
    await expect(page.getByText(ONLY)).toHaveCount(0)
    await option(page, 'Sem papel').check()
    await expect(main(page).getByRole('alert').getByText(ONLY)).toBeVisible()
    await expect(option(page, 'Sem papel')).toBeFocused()
    await expect(password(page)).toHaveCount(0)
  })
})

test.describe('E01-REQ-28: the own account', () => {
  test('says whose it is and, after saving, that the administration closed', async ({ page }) => {
    const titles: string[] = []
    await page.exposeFunction('keepTitle', (shown: string) => titles.push(shown))
    await prepareChange(page, 'vitor', 'Sem papel')
    await expect(main(page)).toContainText('Vitor (você)')
    await expect(effects(page)).toHaveText([
      'Esta é a sua conta. Você sai da Administração na hora.',
      'Passa a poder escrever aulas.',
    ])
    await page.evaluate(() => {
      const keep = () => (window as unknown as { keepTitle: (shown: string) => void }).keepTitle(document.title)
      new MutationObserver(keep).observe(document.head, { childList: true, subtree: true, characterData: true })
    })
    await takeAdministrator(page).click()

    await expect(title(page)).toHaveText(LEFT)
    await expect(title(page)).toBeFocused()
    await expect(main(page)).toContainText('A Administração não abre mais nesta conta. Agora você pode escrever aulas.')
    await expect(page).toHaveTitle(`${LEFT} | Jandaira`)
    await expect(administration(page)).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Trilha' })).toHaveCount(0)
    expect(titles).not.toContain(NOT_FOUND)

    await main(page).getByRole('link', { name: 'Ir para Minhas aulas' }).click()
    await expect(page).toHaveURL('/minhas-aulas')
    await expect(title(page)).toBeFocused()
  })

  test('becoming a reviewer also closes the administration', async ({ page }) => {
    await prepareChange(page, 'vitor', 'Revisor')
    await button(page, 'Dar o papel de Revisor').click()

    await expect(title(page)).toHaveText(LEFT)
    await expect(administration(page)).toHaveCount(0)
  })

  test('the administration open in another tab is not found on its next request', async ({ page, context }) => {
    const otherTab = await context.newPage()
    await otherTab.goto(USERS)
    await expect(count(otherTab)).toHaveText('4 contas')
    await prepareChange(page, 'vitor', 'Sem papel')
    await takeAdministrator(page).click()
    await expect(title(page)).toHaveText(LEFT)

    await button(otherTab, 'Revisores').click()

    await expect(otherTab).toHaveTitle(NOT_FOUND)
    await expect(main(otherTab)).not.toContainText('Carla Dias')
    await expect(administration(otherTab)).toHaveCount(0)
  })

  test('reloading the page after that does not find it', async ({ page }) => {
    await prepareChange(page, 'vitor', 'Sem papel')
    await takeAdministrator(page).click()
    await expect(title(page)).toHaveText(LEFT)
    await page.reload()
    await expect(page).toHaveTitle(NOT_FOUND)
  })

  test('an answer after leaving for a public page closes the administration without moving the person', async ({ page }) => {
    await prepareChange(page, 'vitor', 'Sem papel')
    const release = api.holdRoleChanges()
    await takeAdministrator(page).click()
    await page.getByRole('banner').getByRole('link', { name: 'Jandaira' }).click()
    await expect(page).toHaveURL('/')
    await expect(administration(page)).toBeVisible()
    release()

    await expect(administration(page)).toHaveCount(0)
    await expect(page).toHaveURL('/')
    await expect(page.getByText(LEFT)).toHaveCount(0)
  })

  test('an older reading of the session that arrives late does not open the administration again', async ({ page }) => {
    await prepareChange(page, 'vitor', 'Sem papel')
    const release = api.holdRoleChanges()
    const releaseSession = api.delaySessionAnswers()
    await takeAdministrator(page).click()
    const asked = page.waitForRequest('**/api/v1/session')
    await page.getByRole('banner').getByRole('link', { name: 'Jandaira' }).click()
    await asked
    release()
    await expect(administration(page)).toHaveCount(0)
    releaseSession()
    await page.waitForTimeout(300)

    await expect(administration(page)).toHaveCount(0)
  })

  test('an answer in another page of the administration shows "not found", with the focus', async ({ page }) => {
    await prepareChange(page, 'vitor', 'Sem papel')
    const release = api.holdRoleChanges()
    await takeAdministrator(page).click()
    await administration(page).click()
    await expect(title(page)).toHaveText('Administração')
    release()

    await expect(page).toHaveTitle(NOT_FOUND)
    await expect(page).toHaveURL('/administracao')
    await expect(main(page)).toBeFocused()
    await expect(administration(page)).toHaveCount(0)
  })
})

test.describe('when someone else already changed the role', () => {
  test('says so before looking at the password, and keeps the choice', async ({ page }) => {
    await prepareChange(page, 'elisa', 'Administrador', 'errada')
    api.changeRoleElsewhere('elisa', 'REVIEWER')
    await giveAdministrator(page).click()

    await expect(page.getByText(CHANGED)).toBeFocused()
    await expect(page.getByText(WRONG_PASSWORD)).toHaveCount(0)
    await expect(option(page, 'Administrador')).toBeChecked()
    await expect(option(page, 'Revisor')).toHaveAccessibleName('Revisor (papel atual)')
  })

  test('"Desfazer" the role of reviewer on who became administrator changes nothing', async ({ page }) => {
    await page.goto(screenOf('elisa'))
    await option(page, 'Revisor').check()
    await button(page, 'Dar o papel de Revisor').click()
    await expect(roleIn(page, 'Élisa Nunes')).toHaveText('Revisor')
    api.changeRoleElsewhere('elisa', 'ADMINISTRATOR')
    await undo(page).click()

    await expect(page.getByText(CHANGED)).toBeFocused()
    await expect(page.getByText('Pronto.')).toHaveCount(0)
    await expect(roleIn(page, 'Élisa Nunes')).toHaveText('Administrador')
  })
})

test('who lost the role in the meantime finds no page, with the right password', async ({ page }) => {
  await prepareChange(page, 'elisa', 'Administrador')
  api.revokeAdministrator()
  await giveAdministrator(page).click()

  await expect(page).toHaveTitle(NOT_FOUND)
  await expect(main(page)).toBeFocused()
  await expect(administration(page)).toHaveCount(0)
})

test('without internet, says so, keeps the choice, and can be sent again', async ({ page }) => {
  await prepareChange(page, 'elisa', 'Administrador')
  await api.setOffline(true)
  await giveAdministrator(page).click()
  await expect(main(page).getByRole('alert')).toContainText(['Sem internet, não dá para mudar o papel.'])
  await expect(option(page, 'Administrador')).toBeChecked()

  await api.setOffline(false)
  await giveAdministrator(page).click()
  await expect(page.getByText('Pronto. Élisa Nunes agora tem o papel de Administrador.')).toBeFocused()
})
