import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { SimulatedApi } from './support/simulatedApi'

interface PageUnderTest {
  name: string
  path: string
  title: string
  signedInAs?: string
  isApiDown?: boolean
  /** A conta aberta ainda não confirmou este e-mail. */
  emailToConfirm?: string
  /** A conta aberta tem o papel de Administrador. */
  isAdministrator?: boolean
  /** A lista de usuários não responde. */
  isListHeld?: boolean
  /** A conta ficou esquecida, sem nenhuma página aberta: ela fecha ao abrir. */
  isForgotten?: boolean
  prepare?: (page: Page, api: SimulatedApi) => Promise<void>
}

/** Deixa as regras no estado pedido. */
async function leavePassword(page: Page, password: string, isVisible: boolean) {
  await page.getByLabel('Crie uma senha').fill(password)
  await page.getByLabel('Crie uma senha').press('Tab')
  if (isVisible) await page.getByRole('button', { name: 'Mostrar a senha' }).click()
}

const LINK_CODE = 'codigo-do-link'
const LONGEST_EMAIL = `${'a'.repeat(64)}@${'b'.repeat(185)}.com`

const ALREADY_USED = [{ field: 'email', code: 'ALREADY_USED' }]

async function fillSignUp(page: Page) {
  await page.getByLabel('Seu nome').fill('Ana Souza')
  await page.getByLabel('Seu e-mail').fill('ana@exemplo.com')
  await page.getByLabel('Crie uma senha').fill('Bola#73fim')
  await page.getByLabel('Escreva a senha de novo').fill('Bola#73fim')
}

const signUpLimitStates: PageUnderTest[] = (
  [
    ['ACCOUNTS', 3600, 'Muitas contas foram criadas nesta rede. Espere 60 minutos e tente de novo.'],
    ['USED_EMAILS', 900, 'Foram muitas tentativas. Espere 15 minutos e tente de novo.'],
  ] as const
).map(([limit, seconds, notice]) => ({
  name: `create account while the network waits (${limit})`,
  path: '/criar-conta',
  title: 'Criar conta | Jandaira',
  prepare: async (page, api) => {
    api.limitSignUps(limit, seconds)
    await fillSignUp(page)
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await expect(page.getByText(notice, { exact: true })).toBeFocused()
  },
}))

/** Toca em "Enviar a mensagem de novo" e espera o texto que a tela mostra depois. */
async function sendAgain(page: Page, shown: string) {
  await page.getByRole('button', { name: 'Enviar a mensagem de novo' }).click()
  await expect(page.getByText(shown)).toBeVisible()
}

const LIST_COUNT = '45 contas. Mostrando de 21 a 40'

/** 45 contas, com nome e e-mail do maior tamanho, papel e e-mail por confirmar em uma mesma página. */
function fillAccountList(api: SimulatedApi) {
  api.addListedAccounts(
    ...Array.from({ length: 45 }, (_, index) => ({
      id: `${index}`,
      name: index === 20 ? 'A'.repeat(120) : `Ana ${index}`,
      email: index === 20 ? LONGEST_EMAIL : `ana${index}@exemplo.com`,
      role: index % 5 === 0 ? ('REVIEWER' as const) : null,
      emailConfirmed: index % 5 === 0 || index % 2 === 0,
    })),
  )
}

const usersStates: PageUnderTest[] = (
  [
    {
      name: 'list of users on the second page',
      path: '/administracao/usuarios?pagina=2',
      prepare: async (page) => {
        await expect(page.getByText(LIST_COUNT)).toBeVisible()
        await expect(page.getByText('Revisor', { exact: true }).first()).toBeVisible()
      },
    },
    {
      name: 'list of users loading',
      isListHeld: true,
      prepare: (page) => expect(page.getByText('Carregando as contas…')).toBeVisible(),
    },
    {
      name: 'list of users on a single page',
      path: '/administracao/usuarios?papel=revisores',
      prepare: (page) => expect(page.getByText('9 contas')).toBeVisible(),
    },
    {
      name: 'search of users without a result',
      path: '/administracao/usuarios?busca=zzzz',
      prepare: (page) => expect(page.getByText('Ninguém achado.')).toBeVisible(),
    },
    {
      name: 'role that nobody has',
      path: '/administracao/usuarios?papel=administradores',
      prepare: (page) => expect(page.getByText('Ninguém tem este papel.')).toBeVisible(),
    },
    {
      name: 'list of users that did not open',
      prepare: async (page, api) => {
        await expect(page.getByText('45 contas.')).toBeVisible()
        api.goDown()
        await page.getByRole('button', { name: 'Próxima' }).click()
        await expect(page.getByRole('main').getByRole('alert')).toContainText('A lista não abriu.')
      },
    },
  ] satisfies Partial<PageUnderTest>[]
).map((state) => ({
  path: '/administracao/usuarios',
  title: 'Usuários | Jandaira',
  signedInAs: 'Vitor',
  isAdministrator: true,
  ...state,
}))

const ROLE_ADDRESS = (index: number) => `/administracao/usuarios/${index}/papel?pagina=2`
const REVIEWER = 20
const WITHOUT_ROLE = 22
const UNCONFIRMED = 21

async function giveRole(page: Page) {
  await page.getByLabel('Revisor').check()
  await page.getByRole('button', { name: 'Dar o papel de Revisor' }).click()
}

const ROLE_PASSWORD = 'Bola#73fim'

/** Abre "Mudar papel" da própria conta, que também está na lista. Sem outro administrador, ela é a única. */
async function openOwnRole(page: Page, api: SimulatedApi, { isOnly = false } = {}) {
  const others = { emailConfirmed: true, role: 'ADMINISTRATOR' as const }
  api.registerAccount('vitor@exemplo.com', ROLE_PASSWORD, 'Vitor')
  api.addListedAccounts({ id: 'Vitor', name: 'Vitor', email: 'vitor@exemplo.com', ...others })
  if (!isOnly) api.addListedAccounts({ id: 'rita', name: 'Rita', email: 'rita@exemplo.com', ...others })
  await page.goto('/administracao/usuarios/Vitor/papel')
  await page.getByLabel('Sem papel').check()
}

/** Escreve a senha e tira o próprio papel de Administrador. */
async function leaveAdministration(page: Page, password: string) {
  await page.getByLabel('Confirme a sua senha de administrador').fill(password)
  await page.getByRole('button', { name: 'Tirar o papel de Administrador' }).click()
}

const changeRoleStates: PageUnderTest[] = (
  [
    {
      name: 'of a reviewer',
      prepare: (page) => expect(page.getByLabel('Revisor (papel atual)')).toBeChecked(),
    },
    {
      name: 'with the role to be taken',
      prepare: async (page) => {
        await page.getByLabel('Sem papel').check()
        await expect(page.getByRole('button', { name: 'Tirar o papel de Revisor' })).toBeVisible()
      },
    },
    {
      name: 'with the role to be given',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page) => {
        await page.getByLabel('Revisor').check()
        await expect(page.getByRole('heading', { name: 'O que vai mudar na hora' })).toBeVisible()
      },
    },
    {
      name: 'of an account without the e-mail confirmed',
      path: ROLE_ADDRESS(UNCONFIRMED),
      prepare: (page) => expect(page.getByText('Ainda não confirmou o e-mail')).toBeVisible(),
    },
    {
      name: 'changed by someone else',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page, api) => {
        await page.getByLabel('Revisor').check()
        api.changeRoleElsewhere(`${WITHOUT_ROLE}`, 'REVIEWER')
        await page.getByRole('button', { name: 'Dar o papel de Revisor' }).click()
        await expect(page.getByLabel('Revisor (papel atual)')).toBeChecked()
      },
    },
    {
      name: 'changed by someone else, and not read again',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page, api) => {
        await page.getByLabel('Revisor').check()
        api.changeRoleElsewhere(`${WITHOUT_ROLE}`, 'REVIEWER')
        api.loseNextAccountRead()
        await page.getByRole('button', { name: 'Dar o papel de Revisor' }).click()
        await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
      },
    },
    {
      name: 'without internet',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page, api) => {
        await page.getByLabel('Revisor').check()
        await api.setOffline(true)
        await page.getByRole('button', { name: 'Dar o papel de Revisor' }).click()
        await expect(page.getByText('Sem internet, não dá para mudar o papel.')).toBeVisible()
      },
    },
    {
      name: 'that did not open',
      prepare: async (page, api) => {
        await expect(page.getByLabel('Revisor (papel atual)')).toBeChecked()
        api.loseNextAccountRead()
        await page.reload()
        await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
      },
    },
    {
      name: 'saved, with "Desfazer"',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page) => {
        await giveRole(page)
        await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible()
      },
    },
    {
      name: 'undone',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page) => {
        await giveRole(page)
        await page.getByRole('button', { name: 'Desfazer' }).click()
        await expect(page.getByText('não tem mais o papel de Revisor.')).toBeFocused()
      },
    },
    {
      name: 'with "Desfazer" refused because someone else changed it',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page, api) => {
        await giveRole(page)
        await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible()
        api.changeRoleElsewhere(`${WITHOUT_ROLE}`, null)
        await page.getByRole('button', { name: 'Desfazer' }).click()
        await expect(page.getByText('Outra pessoa já mudou o papel desta conta. Nada foi trocado.')).toBeFocused()
        await expect(page).toHaveTitle('Usuários | Jandaira')
      },
    },
    {
      name: 'with "Desfazer" failing',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page, api) => {
        await giveRole(page)
        await expect(page.getByText(LIST_COUNT)).toBeVisible()
        api.goDown()
        await page.getByRole('button', { name: 'Desfazer' }).click()
        await expect(page.getByText('Não conseguimos falar com a Jandaira.')).toBeVisible()
      },
    },
    {
      name: 'with the role of administrator to be given',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page) => {
        await page.getByLabel('Administrador').check()
        await expect(page.getByLabel('Confirme a sua senha de administrador')).toBeVisible()
      },
    },
    {
      name: 'without the password',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page) => {
        await page.getByLabel('Administrador').check()
        await page.getByRole('button', { name: 'Dar o papel de Administrador' }).click()
        await expect(page.getByText('Escreva a sua senha para mudar o papel.')).toBeVisible()
      },
    },
    {
      name: 'of the own account, with the wrong password',
      prepare: async (page, api) => {
        await openOwnRole(page, api)
        await leaveAdministration(page, 'errada')
        await expect(page.getByText('A senha não está certa. Nada foi mudado.')).toBeVisible()
      },
    },
    {
      name: 'after too many wrong passwords',
      prepare: async (page, api) => {
        await openOwnRole(page, api)
        api.limitPasswordChecks(900)
        await leaveAdministration(page, 'errada')
        await expect(page.getByText('Espere 15 minutos e tente de novo.')).toBeFocused()
      },
    },
    {
      name: 'of the only administrator',
      prepare: async (page, api) => {
        await openOwnRole(page, api, { isOnly: true })
        await expect(page.getByText('Não dá para fazer esta mudança.')).toBeVisible()
      },
    },
    {
      name: 'of who became the only administrator while saving',
      prepare: async (page, api) => {
        await openOwnRole(page, api)
        api.changeRoleElsewhere('rita', null)
        await leaveAdministration(page, ROLE_PASSWORD)
        await expect(page.getByText('Não dá para fazer esta mudança.').locator('..')).toBeFocused()
      },
    },
    {
      name: 'given to another administrator, without "Desfazer"',
      path: ROLE_ADDRESS(WITHOUT_ROLE),
      prepare: async (page, api) => {
        api.registerAccount('vitor@exemplo.com', ROLE_PASSWORD, 'Vitor')
        await page.getByLabel('Administrador').check()
        await page.getByLabel('Confirme a sua senha de administrador').fill(ROLE_PASSWORD)
        await page.getByRole('button', { name: 'Dar o papel de Administrador' }).click()
        await expect(page.getByText('agora tem o papel de Administrador.')).toBeFocused()
      },
    },
    {
      name: 'after leaving the administration',
      prepare: async (page, api) => {
        await openOwnRole(page, api)
        await leaveAdministration(page, ROLE_PASSWORD)
        const left = page.getByRole('heading', { name: 'Você não tem mais o papel de Administrador' })
        await expect(left).toBeFocused()
      },
    },
  ] satisfies Partial<PageUnderTest>[]
).map(({ name, ...state }) => ({
  name: `change role, ${name}`,
  path: ROLE_ADDRESS(REVIEWER),
  title: 'Mudar papel | Jandaira',
  signedInAs: 'Vitor',
  isAdministrator: true,
  ...state,
}))

const sendAgainStates: PageUnderTest[] = (
  [
    {
      name: 'asking for the message again',
      prepare: async (page, api) => {
        api.holdConfirmationEmails()
        await sendAgain(page, 'Enviando a mensagem…')
      },
    },
    { name: 'message sent again', prepare: (page) => sendAgain(page, 'Mensagem enviada de novo.') },
    {
      name: 'too many messages asked',
      prepare: async (page, api) => {
        api.limitConfirmationEmails(5 * 60 * 60)
        await sendAgain(page, 'Espere 5 horas para pedir outra mensagem.')
      },
    },
    {
      name: 'message asked without internet',
      prepare: async (page, api) => {
        await api.setOffline(true)
        await sendAgain(page, 'Sem internet, não dá para continuar.')
      },
    },
    {
      name: 'message asked with the API down',
      prepare: async (page, api) => {
        api.goDown()
        await sendAgain(page, 'Não conseguimos falar com a Jandaira.')
      },
    },
  ] satisfies Pick<PageUnderTest, 'name' | 'prepare'>[]
).map(({ name, prepare }) => ({
  name: `my lessons, ${name}`,
  path: '/minhas-aulas',
  title: 'Minhas aulas | Jandaira',
  signedInAs: 'Ana Souza',
  emailToConfirm: 'ana@exemplo.com',
  prepare,
}))

async function sendSignIn(page: Page, email: string, password: string) {
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByLabel('Sua senha').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

const passwordStates = [
  { state: 'met', password: 'Bola#73fim', word: 'Certo' },
  { state: 'missing', password: 'bola', word: 'Falta' },
  { state: 'repeated', password: 'Bola#77fim', word: 'Repetiu' },
]

const createAccountWithPassword: PageUnderTest[] = passwordStates.flatMap(({ state, password, word }) =>
  [false, true].map((isVisible) => ({
    name: `create account with rules ${state} and the password ${isVisible ? 'visible' : 'hidden'}`,
    path: '/criar-conta',
    title: 'Criar conta | Jandaira',
    prepare: async (page: Page) => {
      await leavePassword(page, password, isVisible)
      await expect(page.getByText(word, { exact: true }).first()).toBeVisible()
    },
  })),
)

/** "Esqueci a senha" com o e-mail de Ana, e o toque em "Enviar o código". */
async function askResetCode(page: Page) {
  await page.getByLabel('Seu e-mail').fill('ana@exemplo.com')
  await page.getByRole('button', { name: 'Enviar o código' }).click()
  await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeFocused()
}

async function typeResetCode(page: Page, api: SimulatedApi, code = '482913') {
  api.addResetCode('ana@exemplo.com', '482913')
  await askResetCode(page)
  await page.getByLabel('Código', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Continuar' }).click()
}

async function changeResetPassword(page: Page, api: SimulatedApi, password = 'Nuvem#82kt') {
  await typeResetCode(page, api)
  await expect(page.getByRole('heading', { name: 'Crie outra senha' })).toBeFocused()
  await page.getByLabel('Crie uma senha').fill(password)
  await page.getByLabel('Escreva a senha de novo').fill(password)
  await page.getByRole('button', { name: 'Trocar a senha' }).click()
}

const TOO_MANY_CODES_IN_THE_NETWORK = 'Muitos códigos foram pedidos nesta rede. Espere 60 minutos e tente de novo.'

/** Deixa passar os 15 minutos da permissão de trocar a senha. */
async function letResetPermissionExpire(page: Page, api: SimulatedApi) {
  await typeResetCode(page, api)
  await expect(page.getByRole('heading', { name: 'Crie outra senha' })).toBeFocused()
  api.expireResetPermission()
  await page.getByLabel('Crie uma senha').fill('Nuvem#82kt')
  await page.getByLabel('Escreva a senha de novo').fill('Nuvem#82kt')
  await page.getByRole('button', { name: 'Trocar a senha' }).click()
  await expect(page.getByText('Passaram 15 minutos', { exact: false })).toBeFocused()
}

/** Envia o mesmo código errado, sem digitar de novo, até a tela mostrar o texto. */
async function repeatWrongCode(page: Page, api: SimulatedApi, lastMessage: string) {
  await typeResetCode(page, api, '111111')
  for (const message of ['mais 4 vezes', 'mais 3 vezes', 'mais 2 vezes', 'mais 1 vez', 'Toque em "Enviar outro código"']) {
    await expect(page.getByText(message, { exact: false })).toBeVisible()
    if (message === lastMessage) return
    await page.getByRole('button', { name: 'Continuar' }).click()
  }
}

const forgotPasswordStates: PageUnderTest[] = (
  [
    { name: 'the e-mail' },
    {
      name: 'an empty e-mail',
      prepare: async (page) => {
        await page.getByRole('button', { name: 'Enviar o código' }).click()
        await expect(page.getByLabel('Seu e-mail')).toBeFocused()
      },
    },
    { name: 'the code', prepare: (page) => askResetCode(page) },
    {
      name: 'an incomplete code',
      prepare: async (page, api) => {
        await typeResetCode(page, api, '4829')
        await expect(page.getByText('O código tem 6 números. Faltam 2.')).toBeVisible()
      },
    },
    {
      name: 'a wrong code',
      prepare: async (page, api) => {
        await typeResetCode(page, api, '111111')
        await expect(page.getByText('Código inválido. Você pode tentar mais 4 vezes.', { exact: true })).toBeVisible()
      },
    },
    { name: 'the last attempt', prepare: (page, api) => repeatWrongCode(page, api, 'mais 1 vez') },
    { name: 'the fifth error', prepare: (page, api) => repeatWrongCode(page, api, 'Toque em "Enviar outro código"') },
    {
      name: 'too many requests, with the e-mail',
      prepare: async (page, api) => {
        api.limitResetCodeRequests('NETWORK', 3600)
        await page.getByLabel('Seu e-mail').fill('ana@exemplo.com')
        await page.getByRole('button', { name: 'Enviar o código' }).click()
        await expect(page.getByRole('alert')).toHaveText(TOO_MANY_CODES_IN_THE_NETWORK)
      },
    },
    {
      name: 'another code asked in less than a minute, after a wrong one',
      prepare: async (page, api) => {
        await typeResetCode(page, api, '111111')
        await expect(page.getByText('mais 4 vezes', { exact: false })).toBeVisible()
        api.limitResetCodeRequests('MINUTE', 40)
        await page.getByRole('button', { name: 'Enviar outro código' }).click()
        await expect(page.getByText('Espere 1 minuto para pedir outro código.', { exact: false })).toBeVisible()
      },
    },
    {
      name: 'too many codes, after the fifth error',
      prepare: async (page, api) => {
        await repeatWrongCode(page, api, 'Toque em "Enviar outro código"')
        api.limitResetCodeRequests('EMAIL', 5 * 3600)
        await page.getByRole('button', { name: 'Enviar outro código' }).click()
        await expect(page.getByText('Você já pediu muitos códigos. Espere 5 horas', { exact: false })).toBeVisible()
      },
    },
    {
      name: 'a code no longer valid',
      prepare: async (page, api) => {
        api.addResetCode('ana@exemplo.com', '777777', 'gone')
        await typeResetCode(page, api, '777777')
        await expect(page.getByText('Toque em "Enviar outro código"', { exact: false })).toBeFocused()
      },
    },
    {
      name: 'another code sent',
      prepare: async (page) => {
        await askResetCode(page)
        await page.getByRole('button', { name: 'Enviar outro código' }).click()
        await expect(page.getByRole('status')).toHaveText('Código novo enviado. Só o mais novo vale.')
      },
    },
    {
      name: 'the code with the API down',
      prepare: async (page, api) => {
        await askResetCode(page)
        api.goDown()
        await page.getByLabel('Código', { exact: true }).fill('482913')
        await page.getByRole('button', { name: 'Continuar' }).click()
        await expect(page.getByRole('alert').first()).toContainText('Não conseguimos falar com a Jandaira.')
      },
    },
    {
      name: 'the new password',
      prepare: async (page, api) => {
        await typeResetCode(page, api)
        await expect(page.getByText('O código está certo. Agora escolha a senha nova.')).toBeVisible()
      },
    },
    {
      name: 'a new password out of the rule, visible',
      prepare: async (page, api) => {
        await changeResetPassword(page, api, 'bola')
        await expect(page.getByLabel('Crie uma senha')).toBeFocused()
        await page.getByRole('button', { name: 'Mostrar a senha' }).click()
      },
    },
    {
      name: 'changing the password',
      prepare: async (page, api) => {
        api.holdPasswordChanges()
        await changeResetPassword(page, api)
        await expect(page.getByText('Trocando sua senha…')).toBeVisible()
      },
    },
    {
      name: 'the permission expired',
      prepare: letResetPermissionExpire,
    },
    {
      name: 'the permission expired, and too many requests',
      prepare: async (page, api) => {
        await letResetPermissionExpire(page, api)
        api.limitResetCodeRequests('NETWORK', 3600)
        await page.getByRole('button', { name: 'Enviar outro código' }).click()
        await expect(page.getByRole('alert')).toHaveText(TOO_MANY_CODES_IN_THE_NETWORK)
      },
    },
    {
      name: 'the password changed',
      prepare: async (page, api) => {
        await changeResetPassword(page, api)
        await expect(page.getByRole('heading', { name: 'Senha trocada' })).toBeFocused()
      },
    },
  ] satisfies Pick<PageUnderTest, 'name' | 'prepare'>[]
).map(({ name, prepare }) => ({
  name: `forgot password, ${name}`,
  path: '/esqueci-a-senha',
  title: 'Esqueci a senha | Jandaira',
  prepare,
}))

// Toda página nova entra nesta lista, também com os erros na tela.
const pages: PageUnderTest[] = [
  { name: 'home', path: '/', title: 'Início | Jandaira' },
  {
    name: 'home with an open account',
    path: '/',
    title: 'Início | Jandaira',
    signedInAs: 'Ana Souza',
    prepare: (page) => expect(page.getByRole('link', { name: 'Minhas aulas' })).toBeVisible(),
  },
  { name: 'not found', path: '/endereco-que-nao-existe', title: 'Página não encontrada | Jandaira' },
  { name: 'create account', path: '/criar-conta', title: 'Criar conta | Jandaira' },
  {
    name: 'create account with errors',
    path: '/criar-conta',
    title: 'Criar conta | Jandaira',
    prepare: async (page) => {
      await page.getByLabel('Crie uma senha').fill('aa')
      await page.getByRole('button', { name: 'Criar conta' }).click()
      await expect(page.getByText('Escreva seu nome.')).toBeVisible()
    },
  },
  ...createAccountWithPassword,
  {
    name: 'create account with the API down',
    path: '/criar-conta',
    title: 'Criar conta | Jandaira',
    isApiDown: true,
    prepare: async (page) => {
      await fillSignUp(page)
      await page.getByRole('button', { name: 'Criar conta' }).click()
      await expect(page.getByRole('alert')).toContainText('Não conseguimos falar com a Jandaira.')
    },
  },
  {
    name: 'create account with an e-mail that has an account',
    path: '/criar-conta',
    title: 'Criar conta | Jandaira',
    prepare: async (page, api) => {
      api.refuseSignUps(409, ALREADY_USED)
      await fillSignUp(page)
      await page.getByRole('button', { name: 'Criar conta' }).click()
      await expect(page.getByRole('button', { name: 'Entrar com este e-mail' })).toBeVisible()
    },
  },
  ...signUpLimitStates,
  { name: 'sign in', path: '/entrar', title: 'Entrar | Jandaira' },
  ...forgotPasswordStates,
  {
    name: 'sign in to go on to a page of the account',
    path: '/minhas-aulas?x=1',
    title: 'Entrar | Jandaira',
    prepare: (page) => expect(page.getByText('Entre de novo para continuar.')).toBeVisible(),
  },
  {
    name: 'sign in with empty fields',
    path: '/entrar',
    title: 'Entrar | Jandaira',
    prepare: async (page) => {
      await sendSignIn(page, '', '')
      await expect(page.getByText('Escreva sua senha.')).toBeVisible()
    },
  },
  {
    name: 'sign in with an incomplete e-mail and the password visible',
    path: '/entrar',
    title: 'Entrar | Jandaira',
    prepare: async (page) => {
      await sendSignIn(page, 'ana@exemplo', 'Bola#73fim')
      await expect(page.getByText('O e-mail está incompleto.')).toBeVisible()
      await page.getByRole('button', { name: 'Mostrar a senha' }).click()
    },
  },
  {
    name: 'sign in with a wrong password',
    path: '/entrar',
    title: 'Entrar | Jandaira',
    prepare: async (page) => {
      await sendSignIn(page, 'ana@exemplo.com', 'Bola#73fin')
      await expect(page.getByText('O e-mail ou a senha não confere.')).toBeFocused()
    },
  },
  {
    name: 'sign in after too many attempts',
    path: '/entrar',
    title: 'Entrar | Jandaira',
    prepare: async (page, api) => {
      api.limitSignIns(900)
      await sendSignIn(page, 'ana@exemplo.com', 'Bola#73fim')
      await expect(page.getByText('Foram muitas tentativas. Espere 15 minutos e tente de novo.')).toBeFocused()
    },
  },
  {
    name: 'sign in with the API down',
    path: '/entrar',
    title: 'Entrar | Jandaira',
    isApiDown: true,
    prepare: async (page) => {
      await sendSignIn(page, 'ana@exemplo.com', 'Bola#73fim')
      await expect(page.getByRole('alert')).toContainText('Não conseguimos falar com a Jandaira.')
    },
  },
  {
    name: 'sign in without internet',
    path: '/entrar',
    title: 'Entrar | Jandaira',
    prepare: async (page, api) => {
      await api.setOffline(true)
      await sendSignIn(page, 'ana@exemplo.com', 'Bola#73fim')
      await expect(page.getByRole('alert')).toContainText('Sem internet, não dá para continuar.')
    },
  },
  {
    name: 'my lessons',
    path: '/minhas-aulas',
    title: 'Minhas aulas | Jandaira',
    // Sem espaço, o nome mais longo que cabe não pode empurrar a página para o lado.
    signedInAs: 'A'.repeat(120),
    prepare: (page) => expect(page.getByText('Você entrou como')).toBeVisible(),
  },
  {
    name: 'my lessons with the API down',
    path: '/minhas-aulas',
    title: 'Minhas aulas | Jandaira',
    isApiDown: true,
    prepare: (page) => expect(page.getByRole('alert')).toBeVisible(),
  },
  {
    name: 'signed out without internet',
    path: '/minhas-aulas',
    title: 'Minhas aulas | Jandaira',
    signedInAs: 'Ana Souza',
    prepare: async (page, api) => {
      await expect(page.getByText('Você entrou como')).toBeVisible()
      await api.setOffline(true)
      await page.getByRole('button', { name: 'Sair' }).click()
      await expect(page.getByRole('heading', { name: 'Você saiu da Jandaira' })).toBeFocused()
    },
  },
  {
    name: 'home when the API did not say if there is an open account',
    path: '/',
    title: 'Início | Jandaira',
    signedInAs: 'Ana Souza',
    isApiDown: true,
    prepare: async (page) => {
      await expect(page.getByRole('banner').getByRole('link', { name: 'Entrar' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
    },
  },
  {
    name: 'my lessons with the e-mail to confirm',
    path: '/minhas-aulas',
    title: 'Minhas aulas | Jandaira',
    // O e-mail mais longo que cabe, sem espaço, não pode empurrar a página para o lado.
    signedInAs: 'Ana Souza',
    emailToConfirm: LONGEST_EMAIL,
    prepare: (page) => expect(page.getByText('Conta criada. Falta confirmar o e-mail.')).toBeVisible(),
  },
  ...sendAgainStates,
  {
    name: 'confirm the e-mail',
    path: `/confirmar-email#${LINK_CODE}`,
    title: 'Confirme seu e-mail | Jandaira',
    prepare: (page) => expect(page.getByRole('button', { name: 'Sim, confirmar meu e-mail' })).toBeVisible(),
  },
  {
    name: 'confirm the e-mail with the server down',
    path: `/confirmar-email#${LINK_CODE}`,
    title: 'Confirme seu e-mail | Jandaira',
    prepare: async (page, api) => {
      api.goDown()
      await page.getByRole('button', { name: 'Sim, confirmar meu e-mail' }).click()
      await expect(page.getByRole('alert')).toContainText('Não conseguimos falar com a Jandaira.')
    },
  },
  {
    name: 'confirm the e-mail without internet',
    path: `/confirmar-email#${LINK_CODE}`,
    title: 'Confirme seu e-mail | Jandaira',
    prepare: async (page, api) => {
      await api.setOffline(true)
      await page.getByRole('button', { name: 'Sim, confirmar meu e-mail' }).click()
      await expect(page.getByRole('alert')).toContainText('Sem internet, não dá para continuar.')
    },
  },
  {
    name: 'open the link with the API down',
    path: `/confirmar-email#${LINK_CODE}`,
    title: 'Confirme seu e-mail | Jandaira',
    isApiDown: true,
    prepare: (page) => expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible(),
  },
  {
    name: 'e-mail confirmed',
    path: `/confirmar-email#${LINK_CODE}`,
    title: 'Confirme seu e-mail | Jandaira',
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Sim, confirmar meu e-mail' }).click()
      await expect(page).toHaveTitle('E-mail confirmado | Jandaira')
    },
  },
  {
    name: 'link that is no longer valid',
    path: '/confirmar-email#codigo-inventado',
    title: 'Este link não vale mais | Jandaira',
  },
  {
    name: 'administration',
    path: '/administracao',
    title: 'Administração | Jandaira',
    signedInAs: 'A'.repeat(120),
    isAdministrator: true,
    prepare: async (page) => {
      await expect(page.getByRole('main').getByRole('link', { name: 'Usuários' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Administração' })).toHaveAttribute('aria-current', 'page')
    },
  },
  {
    name: 'home with the header of the administrator',
    path: '/',
    title: 'Início | Jandaira',
    signedInAs: 'Vitor',
    isAdministrator: true,
    prepare: (page) => expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible(),
  },
  {
    name: 'administration with the API down',
    path: '/administracao',
    title: 'Administração | Jandaira',
    isApiDown: true,
    prepare: (page) => expect(page.getByRole('alert')).toBeVisible(),
  },
  {
    name: 'administration for an account without the role',
    path: '/administracao',
    title: 'Página não encontrada | Jandaira',
    signedInAs: 'Ana Souza',
  },
  ...usersStates,
  ...changeRoleStates,
  {
    name: 'sign in after the forgotten account closed',
    path: '/minhas-aulas',
    title: 'Entrar | Jandaira',
    signedInAs: 'Ana Souza',
    isForgotten: true,
    prepare: (page) => expect(page.getByText('Entre de novo para continuar.')).toBeVisible(),
  },
  {
    name: 'signed out',
    path: '/voce-saiu',
    title: 'Você saiu | Jandaira',
    prepare: (page) => expect(page.getByRole('heading', { name: 'Você saiu da Jandaira' })).toBeVisible(),
  },
]

for (const pageUnderTest of pages) {
  const { name, path, title, signedInAs, isApiDown, emailToConfirm, isAdministrator, isListHeld, isForgotten, prepare } =
    pageUnderTest
  test.describe(name, () => {
    test.beforeEach(async ({ page, context }) => {
      const api = await SimulatedApi.start(context, { hasRecentMark: !isForgotten })
      api.addConfirmationLink(LINK_CODE, 'A'.repeat(120), LONGEST_EMAIL)
      if (signedInAs) {
        const emailConfirmed = !emailToConfirm
        api.openAccount(signedInAs, signedInAs, { email: emailToConfirm, emailConfirmed, administrator: isAdministrator })
      }
      fillAccountList(api)
      if (isListHeld) api.holdNextList()
      if (isApiDown) api.goDown()
      await page.goto(path)
      await expect(page).toHaveTitle(title)
      await prepare?.(page, api)
    })

    test('has no WCAG 2.2 A or AA violation', async ({ page }) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
    })

    test('does not require sideways scrolling', async ({ page }) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })

    test('says it is independent from the government', async ({ page }) => {
      await expect(page.getByRole('contentinfo')).toContainText(
        'Iniciativa independente, sem vínculo com o governo.',
      )
    })

    test('links, buttons and fields are at least 44 px tall', async ({ page }) => {
      const targets = page.locator('a:not(.skip-link), button, input, select')
      for (const target of await targets.all()) {
        const height = (await target.boundingBox())?.height ?? 0
        // O Firefox mede 43,99998 onde há 44.
        const rounded = Math.round(height * 100) / 100
        expect(rounded, await target.evaluate((element) => element.outerHTML)).toBeGreaterThanOrEqual(44)
      }
    })
  })
}

test('the keyboard reaches the content on the first Tab', async ({ page }) => {
  await page.goto('/')
  const skipLink = page.getByRole('link', { name: 'Ir para o conteúdo' })
  // Em máquina lenta, o Tab chegaria antes de a página ser desenhada e se perderia.
  await expect(skipLink).toBeAttached()
  await page.keyboard.press('Tab')
  await expect(skipLink).toBeFocused()
  await expect(skipLink).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})

test('changing pages moves the focus to the title', async ({ page }) => {
  await page.goto('/endereco-que-nao-existe')
  await page.getByRole('link', { name: 'Voltar para o início' }).click()
  await expect(page).toHaveTitle('Início | Jandaira')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('reduced motion disables smooth scrolling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto')
})

test('the home page says the editor brings the guidance', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('main')).toContainText('O próprio editor traz a orientação de que você precisa.')
  await expect(page.getByRole('main')).not.toContainText('Perguntas curtas')
})

test('opens offline after the first visit', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Prepare a aula uma vez. Ela sai pronta para todos.',
  )
})
