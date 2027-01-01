import { expect, type Locator, type Page, test } from '@playwright/test'
import type { ListedAccount } from '../src/api/accounts'
import { SimulatedApi } from './support/simulatedApi'

const PASSWORD = 'Bola#73fim'
const USERS = '/administracao/usuarios'
const NOT_FOUND = 'Página não encontrada | Jandaira'

const main = (page: Page) => page.getByRole('main')
const listTitle = (page: Page) => main(page).getByRole('heading', { level: 2 })
const count = (page: Page) => main(page).getByRole('status')
const items = (page: Page) => main(page).locator('.list > li')
const pagination = (page: Page) => page.getByRole('navigation', { name: 'Paginação' })
const pageButton = (page: Page, name: string) => pagination(page).getByRole('button', { name, exact: true })
const currentPage = (page: Page) => pagination(page).locator('[aria-current="page"]')
const search = (page: Page) => page.getByLabel('Procurar pelo nome ou e-mail')
const order = (page: Page) => page.getByLabel('Ordenar por')
const size = (page: Page) => page.getByLabel('Itens por página')
const alert = (page: Page) => main(page).getByRole('alert')
/** Escolhe como a pessoa faz: com o foco no campo, que o Playwright não dá sozinho. */
const choose = async (field: Locator, option: string) => {
  await field.focus()
  await field.selectOption(option)
}
const roleButton = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Quais contas mostrar' }).getByRole('button', { name })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
  api.registerAccount('vitor@exemplo.com', PASSWORD, 'Vitor', 'vitor', { administrator: true })
})

const account = (id: string, name: string, others: Partial<ListedAccount> = {}): ListedAccount => ({
  id,
  name,
  email: `${id}@exemplo.com`,
  role: null,
  emailConfirmed: true,
  ...others,
})

/** "Pessoa 01", "Pessoa 02"…, cadastradas nesta ordem. */
function addPeople(total: number) {
  const numbers = Array.from({ length: total }, (_, index) => `${index + 1}`.padStart(2, '0'))
  api.addListedAccounts(...numbers.map((number) => account(`pessoa${number}`, `Pessoa ${number}`)))
}

async function openUsers(page: Page, address = '') {
  api.openAccount('Vitor', 'vitor', { administrator: true })
  await page.goto(USERS + address)
  await expect(page).toHaveTitle('Usuários | Jandaira')
  await expect(count(page)).not.toHaveText('Carregando as contas…')
}

async function signIn(page: Page) {
  await page.getByLabel('Seu e-mail').fill('vitor@exemplo.com')
  await page.getByLabel('Sua senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

test.describe('E01-REQ-26: only the administrator sees the list', () => {
  test('for an account without the role, the page does not exist, and nothing is asked', async ({ page }) => {
    api.openAccount('Ana Souza')
    await page.goto(USERS)

    await expect(page).toHaveTitle(NOT_FOUND)
    await expect(page).toHaveURL(USERS)
    expect(api.receivedLists).toEqual([])
  })

  test('without a session, leads to "Entrar" and back to the same page of the list', async ({ page }) => {
    addPeople(45)
    await page.goto(`${USERS}?pagina=2`)

    await expect(page).toHaveURL('/entrar?voltar=%2Fadministracao%2Fusuarios%3Fpagina%3D2')
    await signIn(page)

    await expect(page).toHaveURL(`${USERS}?pagina=2`)
    await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 40')
  })

  test('a session that ended with the list open leads to "Entrar" and back', async ({ page }) => {
    addPeople(45)
    await openUsers(page)
    api.endSession()

    await pageButton(page, 'Próxima').click()

    await expect(page).toHaveURL('/entrar?voltar=%2Fadministracao%2Fusuarios%3Fpagina%3D2')
    await expect(page.getByText('Entre de novo para continuar.')).toBeVisible()
    await signIn(page)
    await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 40')
  })

  test('a role lost with the list open shows "not found"', async ({ page }) => {
    addPeople(45)
    await openUsers(page)
    api.revokeAdministrator()

    await pageButton(page, 'Próxima').click()

    await expect(page).toHaveTitle(NOT_FOUND)
    await expect(page.getByRole('main')).not.toContainText('Pessoa')
    await expect(page.getByRole('banner').getByRole('link', { name: 'Administração' })).toHaveCount(0)
    await expect(main(page)).toBeFocused()
  })

  test('signing out with the list open leads to "Você saiu"', async ({ page }) => {
    addPeople(3)
    await openUsers(page)
    await page.getByRole('button', { name: 'Sair', exact: true }).click()
    await expect(page).toHaveURL('/voce-saiu')
  })

  test('"Administração" leads to the list, which says what it is for and where it is', async ({ page }) => {
    api.addListedAccounts(account('vitor', 'Vitor', { role: 'ADMINISTRATOR' }))
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto('/administracao')
    await main(page).getByRole('link', { name: 'Usuários' }).click()

    await expect(page).toHaveURL(USERS)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Usuários')
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await expect(main(page)).toContainText('Ache uma pessoa para dar ou tirar o papel de Revisor ou de Administrador.')
    await expect(page.getByRole('navigation', { name: 'Trilha' })).toContainText('Administração›Usuários')
    await page.getByRole('navigation', { name: 'Trilha' }).getByRole('link').click()
    await expect(page).toHaveURL('/administracao')
  })
})

test.describe('the accounts', () => {
  test('each one shows the name, the e-mail and the role, and the own account says so', async ({ page }) => {
    api.addListedAccounts(
      account('vitor', 'Vitor', { role: 'ADMINISTRATOR' }),
      account('carla', 'Carla Dias', { role: 'REVIEWER' }),
      account('davi', 'Davi Rocha', { emailConfirmed: false }),
      account('outro', 'Vitor'),
    )
    await openUsers(page)

    await expect(items(page)).toHaveText([
      // O nome, depois de "Mudar papel", é só para o leitor de tela.
      'Carla Diascarla@exemplo.comRevisorMudar papel de Carla Dias',
      'Davi Rochadavi@exemplo.comAinda não confirmou o e-mail, então não pode ter papel.',
      'Vitor (você)vitor@exemplo.comAdministradorMudar papel de Vitor',
      'Vitoroutro@exemplo.comMudar papel de Vitor',
    ])
    await expect(count(page)).toHaveText('4 contas')
    await expect(listTitle(page)).toHaveText('Todas as contas')
    await expect(items(page).getByRole('link')).toHaveCount(3)
  })

  test('open by name and can be sorted in four ways', async ({ page }) => {
    api.addListedAccounts(account('b', 'Bruno'), account('a1', 'Álvaro'), account('a2', 'ana'))
    await openUsers(page)
    const names = items(page).locator('strong')

    await expect(names).toHaveText(['Álvaro', 'ana', 'Bruno'])
    for (const [label, value, expected] of [
      ['Nome, de Z a A', 'nome-za', ['Bruno', 'ana', 'Álvaro']],
      ['Cadastro mais recente', 'cadastro-recente', ['ana', 'Álvaro', 'Bruno']],
      ['Cadastro mais antigo', 'cadastro-antigo', ['Bruno', 'Álvaro', 'ana']],
    ] as const) {
      await choose(order(page), label)
      await expect(names).toHaveText([...expected])
      await expect(page).toHaveURL(`${USERS}?ordem=${value}`)
      await expect(order(page)).toBeFocused()
    }
    await order(page).selectOption({ label: 'Nome, de A a Z' })
    await expect(page).toHaveURL(USERS)
  })

  test('the buttons show only one role, and the pressed one says so', async ({ page }) => {
    api.addListedAccounts(account('vitor', 'Vitor', { role: 'ADMINISTRATOR' }), account('ana', 'Ana'))
    await openUsers(page)
    await expect(roleButton(page, 'Todos')).toHaveAttribute('aria-pressed', 'true')

    await roleButton(page, 'Administradores').click()

    await expect(listTitle(page)).toHaveText('Administradores')
    await expect(count(page)).toHaveText('1 conta')
    await expect(page).toHaveURL(`${USERS}?papel=administradores`)
    await expect(roleButton(page, 'Administradores')).toHaveAttribute('aria-pressed', 'true')
    await expect(roleButton(page, 'Todos')).toHaveAttribute('aria-pressed', 'false')
    await expect(roleButton(page, 'Administradores')).toBeFocused()

    await roleButton(page, 'Revisores').click()
    await expect(count(page)).toHaveText('Ninguém tem este papel.')
    await expect(items(page)).toHaveCount(0)
    await expect(pagination(page)).toHaveCount(0)
  })
})

test.describe('E01-REQ-36: the search', () => {
  test('finds part of the name, says the new count and keeps the focus and the letters', async ({ page }) => {
    addPeople(45)
    api.addListedAccounts(account('elisa', 'Élisa Nunes'))
    await openUsers(page, '?pagina=2')

    await search(page).pressSequentially('elisa ', { delay: 30 })

    await expect(count(page)).toHaveText('1 conta')
    await expect(items(page)).toContainText(['Élisa Nunes'])
    await expect(page).toHaveURL(`${USERS}?busca=elisa`)
    await expect(search(page)).toBeFocused()
    await expect(search(page)).toHaveValue('elisa ')
    // Uma pausa, um pedido: não um por letra.
    expect(api.receivedLists.map((list) => list.search)).toEqual([undefined, 'elisa'])
    await expect(page).toHaveTitle('Usuários | Jandaira')
  })

  test('typing does not create an entry in the history for each pause', async ({ page }) => {
    addPeople(3)
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto('/administracao')
    await main(page).getByRole('link', { name: 'Usuários' }).click()
    for (const text of ['pes', 'pessoa 0', 'pessoa 02']) {
      await search(page).fill(text)
      await expect(page).toHaveURL(new RegExp(`busca=${text.replace(' ', '\\+')}$`))
    }

    await page.goBack()

    await expect(page).toHaveURL('/administracao')
  })

  test('changing the role clears the search', async ({ page }) => {
    api.addListedAccounts(
      account('elisa', 'Élisa Nunes'),
      account('rita', 'Rita Alves', { role: 'ADMINISTRATOR' }),
      account('joao', 'João Melo', { role: 'ADMINISTRATOR' }),
    )
    await openUsers(page)
    await search(page).fill('elisa')
    await expect(count(page)).toHaveText('1 conta')

    await roleButton(page, 'Administradores').click()

    await expect(search(page)).toHaveValue('')
    await expect(page).toHaveURL(`${USERS}?papel=administradores`)
    await expect(count(page)).toHaveText('2 contas')

    // Voltar traz a busca de volta, no endereço e no campo.
    await page.goBack()
    await expect(search(page)).toHaveValue('elisa')
    await expect(count(page)).toHaveText('1 conta')
  })

  test('changing the role right after typing also forgets what was typed', async ({ page }) => {
    addPeople(3)
    await openUsers(page)
    await search(page).fill('pessoa 02')
    await roleButton(page, 'Revisores').click()

    await page.waitForTimeout(800)

    await expect(page).toHaveURL(`${USERS}?papel=revisores`)
    await expect(search(page)).toHaveValue('')
  })

  test('two cells pasted from a spreadsheet, with a tab between them, find the account', async ({ page }) => {
    addPeople(12)
    await openUsers(page)
    await search(page).fill('pessoa\t02')

    await expect(count(page)).toHaveText('1 conta')
    await expect(items(page)).toContainText(['Pessoa 02'])
    await expect(page).toHaveURL(`${USERS}?busca=pessoa+02`)
  })

  test('going to a page right after typing forgets what was typed', async ({ page }) => {
    addPeople(45)
    await openUsers(page)
    await search(page).fill('pessoa 02')
    await pageButton(page, 'Página 2').click()

    await page.waitForTimeout(800)

    await expect(page).toHaveURL(`${USERS}?pagina=2`)
    await expect(search(page)).toHaveValue('')
    await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 40')
  })

  test('going back right after typing forgets what was typed', async ({ page }) => {
    addPeople(45)
    await openUsers(page)
    await pageButton(page, 'Página 3').click()
    await expect(count(page)).toHaveText('45 contas. Mostrando de 41 a 45')
    await pageButton(page, 'Página 2').click()
    await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 40')
    await search(page).fill('pessoa 02')
    await page.goBack()

    await page.waitForTimeout(800)

    await expect(page).toHaveURL(`${USERS}?pagina=3`)
    await expect(search(page)).toHaveValue('')
    await expect(count(page)).toHaveText('45 contas. Mostrando de 41 a 45')
  })

  test('without a result, says what to do, without the pagination', async ({ page }) => {
    addPeople(3)
    await openUsers(page)
    await search(page).fill('zzzz')

    await expect(count(page)).toHaveText('Ninguém achado. Tente outra parte do nome ou do e-mail.')
    await expect(pagination(page)).toHaveCount(0)
  })

  test('an answer that arrives late does not replace the last search', async ({ page }) => {
    addPeople(12)
    await openUsers(page)
    const release = api.holdNextList()
    await search(page).fill('pessoa 01')
    await expect.poll(() => api.receivedLists.at(-1)?.search).toBe('pessoa 01')
    await search(page).fill('pessoa 02')
    await expect(items(page)).toContainText(['Pessoa 02'])

    release()
    await page.waitForTimeout(300)

    await expect(items(page)).toHaveCount(1)
    await expect(items(page)).toContainText(['Pessoa 02'])
  })
})

test.describe('INV-11: the pages', () => {
  test('the second page says which accounts it shows, and the focus goes to the title of the list', async ({ page }) => {
    addPeople(45)
    await openUsers(page)
    await expect(items(page)).toHaveCount(20)
    await expect(size(page)).toHaveValue('20')

    await pageButton(page, 'Página 2').click()

    await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 40')
    await expect(listTitle(page)).toBeFocused()
    await expect(page).toHaveURL(`${USERS}?pagina=2`)
    await expect(currentPage(page)).toHaveText('2')
    await expect(currentPage(page)).toHaveAccessibleName('Página 2, página atual')
    await expect(pagination(page).getByRole('listitem')).toHaveText(['Anterior', '1', '2', '3', 'Próxima'])
    await expect(items(page).first()).toContainText('Pessoa 21')
    await expect(listTitle(page)).toBeInViewport()
  })

  test('each control goes back to the first page and keeps the focus', async ({ page }) => {
    addPeople(45)
    for (const [change, control] of [
      [() => choose(size(page), '10'), size(page)],
      [() => choose(order(page), 'nome-za'), order(page)],
      [() => search(page).fill('pessoa'), search(page)],
      [() => roleButton(page, 'Revisores').click(), roleButton(page, 'Revisores')],
    ] as const) {
      await openUsers(page, '?pagina=2')
      await change()
      await expect(page).not.toHaveURL(/pagina=/)
      await expect(page).not.toHaveURL(USERS)
      await expect(count(page)).not.toHaveText(/Mostrando de 21/)
      await expect(control).toBeFocused()
    }
  })

  test('the address opens the same page, and going back shows the page before', async ({ page }) => {
    addPeople(45)
    await openUsers(page, '?pagina=2&itens=10')
    await expect(count(page)).toHaveText('45 contas. Mostrando de 11 a 20')
    await expect(size(page)).toHaveValue('10')

    await pageButton(page, 'Próxima').click()
    await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 30')
    await page.goBack()

    await expect(count(page)).toHaveText('45 contas. Mostrando de 11 a 20')
    await expect(page).toHaveURL(`${USERS}?pagina=2&itens=10`)
  })

  test('values that are not foreseen open the list as usual, without an error', async ({ page }) => {
    addPeople(45)
    await openUsers(page, '?pagina=abc&itens=7&ordem=xyz&papel=chefe')

    await expect(count(page)).toHaveText('45 contas. Mostrando de 1 a 20')
    await expect(order(page)).toHaveValue('nome-az')
    await expect(roleButton(page, 'Todos')).toHaveAttribute('aria-pressed', 'true')
    await expect(alert(page)).toHaveText('')
  })

  test('a page beyond the last one becomes the last, and going back does not pass through it', async ({ page }) => {
    addPeople(45)
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto('/administracao')
    await page.goto(`${USERS}?pagina=99`)

    await expect(page).toHaveURL(`${USERS}?pagina=3`)
    await expect(count(page)).toHaveText('45 contas. Mostrando de 41 a 45')
    await page.goBack()
    await expect(page).toHaveURL('/administracao')
  })

  test('the buttons and fields are at least 44 px wide and tall, with a text of 16 px', async ({ page }) => {
    addPeople(45)
    await openUsers(page, '?pagina=2')
    for (const target of await pagination(page).locator('button, select').all()) {
      const box = await target.boundingBox()
      // O Firefox mede 43,99998 onde há 44.
      expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(44)
      expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44)
      await expect(target).toHaveCSS('font-size', '16px')
    }
  })
})

test.describe('when the list does not open', () => {
  test('says so, with the reason, and "Tentar de novo" brings it', async ({ page }) => {
    addPeople(45)
    await openUsers(page)
    api.goDown()
    await pageButton(page, 'Próxima').click()

    await expect(alert(page)).toContainText('A lista não abriu.')
    await expect(alert(page)).toContainText('Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.')
    await expect(items(page)).toHaveCount(0)

    api.comeBack()
    await page.getByRole('button', { name: 'Tentar de novo' }).click()

    await expect(count(page)).toHaveText('45 contas. Mostrando de 21 a 40')
    await expect(alert(page)).toHaveText('')
    await expect(listTitle(page)).toBeFocused()
  })

  test('without internet, says that it is the internet', async ({ page }) => {
    addPeople(45)
    await openUsers(page)
    await api.setOffline(true)
    await choose(size(page), '50')

    await expect(alert(page)).toContainText('A lista não abriu.')
    await expect(alert(page)).toContainText(
      'Sem internet, não dá para ver a lista. Tente de novo quando a internet voltar.',
    )
    await expect(size(page)).toBeFocused()
  })

  test('with the API down from the start, shows the title and says so', async ({ page }) => {
    api.goDown()
    await page.goto(USERS)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Usuários')
    await expect(alert(page)).toHaveText('Não conseguimos falar com a Jandaira. Tente de novo em alguns minutos.')
  })

  test('while the list does not arrive, says that it is loading', async ({ page }) => {
    addPeople(3)
    const release = api.holdNextList()
    api.openAccount('Vitor', 'vitor', { administrator: true })
    await page.goto(USERS)

    await expect(count(page)).toHaveText('Carregando as contas…')
    release()
    await expect(count(page)).toHaveText('3 contas')
  })
})
