import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { onlyTheMark, SimulatedApi } from './support/simulatedApi'

const OFFLINE =
  'Não deu para sair, porque a internet caiu. Sua conta continua aberta neste aparelho. Tente de novo quando a internet voltar.'
const SERVER =
  'Não conseguimos falar com a Jandaira. Sua conta pode continuar aberta neste aparelho. Tente sair de novo em alguns minutos.'

const header = (page: Page) => page.getByRole('banner')
const signOutButton = (page: Page) => page.getByRole('button', { name: 'Sair', exact: true })
const myLessonsLink = (page: Page) => header(page).getByRole('link', { name: 'Minhas aulas' })
const createAccountLink = (page: Page) => header(page).getByRole('link', { name: 'Criar conta' })
const signedOutTitle = (page: Page) => page.getByRole('heading', { level: 1, name: 'Você saiu da Jandaira' })

// Com o service worker ativo, alguns pedidos não passariam pela API simulada.
test.use({ serviceWorkers: 'block' })

let api: SimulatedApi

test.beforeEach(async ({ context }) => {
  api = await SimulatedApi.start(context)
  api.openAccount('Ana Souza')
})

async function openMyLessons(page: Page) {
  await page.goto('/minhas-aulas')
  await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
}

async function openInAnotherTab(context: BrowserContext, path: string) {
  const otherTab = await context.newPage()
  await otherTab.goto(path)
  return otherTab
}

async function fillSignUp(page: Page, name: string) {
  await page.getByLabel('Seu nome').fill(name)
  await page.getByLabel('Seu e-mail').fill('bia@exemplo.com')
  await page.getByLabel('Crie uma senha').fill('Bola#73fim')
  await page.getByLabel('Escreva a senha de novo').fill('Bola#73fim')
}

async function expectEmptyForm(page: Page) {
  for (const label of ['Seu nome', 'Seu e-mail', 'Crie uma senha', 'Escreva a senha de novo']) {
    await expect(page.getByLabel(label)).toHaveValue('')
  }
}

async function expectSignedOut(page: Page) {
  await expect(page).toHaveURL('/voce-saiu')
  await expect(page).toHaveTitle('Você saiu | Jandaira')
  await expect(signedOutTitle(page)).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Ana')
}

/** Anota todo texto que passa pela tela, mesmo que por um instante. */
async function recordEverythingShown(page: Page): Promise<() => Promise<string>> {
  await page.evaluate(() => {
    const shown: string[] = [document.body.innerText]
    Object.assign(window, { shown })
    new MutationObserver(() => shown.push(document.body.innerText)).observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  })
  return () => page.evaluate(() => (window as unknown as { shown: string[] }).shown.join('\n'))
}

/** O navegador avisa a página assim quando a congela, ao sair dela, e quando a traz de volta. */
async function dispatchPageTransition(page: Page, type: 'pagehide' | 'pageshow') {
  await page.evaluate((name) => {
    window.dispatchEvent(new PageTransitionEvent(name, { persisted: true }))
  }, type)
}

test.describe('E01-REQ-09: sign out', () => {
  for (const path of ['/', '/minhas-aulas']) {
    test(`"Sair" is written in the header of "${path}", next to "Minhas aulas"`, async ({ page }) => {
      await page.goto(path)
      await expect(header(page).getByRole('link')).toHaveText([/^Jandaira/, 'Minhas aulas'])
      await expect(header(page).getByRole('button')).toHaveText(['Sair'])
      await expect(signOutButton(page)).toBeInViewport({ ratio: 1 })
    })
  }

  test('without an open account there is no "Sair"', async ({ page }) => {
    api.endSession()
    await page.goto('/')
    await expect(createAccountLink(page)).toBeVisible()
    await expect(signOutButton(page)).toHaveCount(0)
  })

  for (const path of ['/', '/minhas-aulas']) {
    test(`one touch in "${path}" signs out`, async ({ page }) => {
      await page.goto(path)
      await signOutButton(page).click()

      await expectSignedOut(page)
      await expect(signedOutTitle(page)).toBeFocused()
      const content = page.getByRole('main')
      await expect(content).toContainText(
        'Suas aulas não ficaram guardadas neste aparelho. Para vê-las, entre de novo.',
      )
      await expect(content).not.toContainText('Google')
      await expect(content.getByRole('link')).toHaveText(['Entrar'])
      await expect(signOutButton(page)).toHaveCount(0)
      expect(api.receivedSignOuts).toHaveLength(1)
      expect(api.receivedSignOuts[0]).toHaveProperty('x-jandaira-request')

      await content.getByRole('link', { name: 'Entrar' }).click()
      await expect(page).toHaveURL('/entrar')
      await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeFocused()
      await expect(page.getByText('Entre de novo para continuar.')).toHaveCount(0)
    })
  }

  test('says it only after the API confirms, and sends only once', async ({ page }) => {
    const release = api.holdSignOuts()
    await openMyLessons(page)
    await signOutButton(page).dblclick()
    await expect(page.getByRole('status')).toHaveText('Saindo…')
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await expect(page).toHaveURL('/minhas-aulas')
    release()
    await expectSignedOut(page)
    expect(api.receivedSignOuts).toHaveLength(1)
  })

  test('works when the session had already ended', async ({ page }) => {
    await openMyLessons(page)
    api.endSession()
    await signOutButton(page).click()
    await expectSignedOut(page)
  })

  test('"/voce-saiu" leads to "Minhas aulas" when the account is open', async ({ page }) => {
    await page.goto('/voce-saiu')
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await expect(page).toHaveURL('/minhas-aulas')
  })

  test('"/voce-saiu" says nothing that the API did not confirm', async ({ page }) => {
    const release = api.delaySessionAnswers()
    await page.goto('/voce-saiu')
    await expect(page.getByText('Abrindo…')).toBeVisible()
    await expect(signedOutTitle(page)).toHaveCount(0)
    api.goDown()
    await page.goto('/voce-saiu')
    await expect(page).toHaveURL('/')
    release()
  })
})

test.describe('E01-REQ-09: the other tabs', () => {
  test('"Minhas aulas" becomes "Você saiu da Jandaira" by itself', async ({ page, context }) => {
    await openMyLessons(page)
    const otherTab = await openInAnotherTab(context, '/minhas-aulas')
    await expect(otherTab.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await signOutButton(page).click()
    await expectSignedOut(page)
    await expectSignedOut(otherTab)
  })

  test('a public page stays, and the header goes back to "Criar conta"', async ({ page, context }) => {
    await openMyLessons(page)
    for (const path of ['/', '/endereco-que-nao-existe']) {
      api.openAccount('Ana Souza')
      const otherTab = await openInAnotherTab(context, path)
      await openMyLessons(page)
      await expect(myLessonsLink(otherTab)).toBeVisible()
      await signOutButton(page).click()
      await expectSignedOut(page)
      await expect(createAccountLink(otherTab)).toBeVisible()
      await expect(signOutButton(otherTab)).toHaveCount(0)
      await expect(otherTab).toHaveURL(path)
    }
  })

  test('a late answer does not bring the name back in any tab', async ({ page, context }) => {
    await openMyLessons(page)
    const otherTab = await openInAnotherTab(context, '/')
    await expect(myLessonsLink(otherTab)).toBeVisible()
    const release = api.delaySessionAnswers()
    for (const tab of [page, otherTab]) {
      const asked = tab.waitForRequest('**/api/v1/session')
      await header(tab).getByRole('link', { name: tab === page ? /^Jandaira/ : 'Minhas aulas' }).click()
      await asked
    }
    await signOutButton(page).click()
    await expect(signedOutTitle(page)).toBeVisible()
    await expect(signedOutTitle(otherTab)).toBeVisible()

    const shown = await Promise.all([page, otherTab].map(recordEverythingShown))
    const answers = [page, otherTab].map((tab) => tab.waitForResponse('**/api/v1/session'))
    release()
    await Promise.all(answers)
    await expectSignedOut(page)
    await expectSignedOut(otherTab)
    for (const read of shown) expect(await read()).not.toContain('Ana')
  })

  test('"Criar conta" stays open, with the form empty', async ({ page, context }) => {
    api.endSession()
    const otherTab = await openInAnotherTab(context, '/criar-conta')
    await fillSignUp(otherTab, 'Ana Souza')
    api.openAccount('Ana Souza')
    await openMyLessons(page)
    await signOutButton(page).click()
    await expectSignedOut(page)
    await expectEmptyForm(otherTab)
    await expect(otherTab).toHaveURL('/criar-conta')
  })

  test('a sign-up answered after the sign-out does not bring the name back', async ({ page, context }) => {
    api.endSession()
    const otherTab = await openInAnotherTab(context, '/criar-conta')
    await fillSignUp(otherTab, 'Ana Souza')
    const release = api.delaySignUpAnswers()
    const sent = otherTab.waitForRequest('**/api/v1/accounts')
    await otherTab.getByRole('button', { name: 'Criar conta' }).click()
    await sent
    await openMyLessons(page)
    await signOutButton(page).click()
    await expectSignedOut(page)
    await expectEmptyForm(otherTab)

    const readShown = await recordEverythingShown(otherTab)
    const askedAgain = otherTab.waitForResponse('**/api/v1/session')
    release()
    await askedAgain
    await expectEmptyForm(otherTab)
    expect(await readShown()).not.toContain('Ana')
  })

  test('find out about the sign-out even when its answer is lost', async ({ page, context }) => {
    await openMyLessons(page)
    const otherTab = await openInAnotherTab(context, '/minhas-aulas')
    await expect(otherTab.getByText('Você entrou como Ana Souza.')).toBeVisible()
    api.loseSignOutAnswers()
    await signOutButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)

    await header(page).getByRole('link', { name: /^Jandaira/ }).click()
    await expect(createAccountLink(page)).toBeVisible()
    await expectSignedOut(otherTab)
  })

  test('the tab that tried to sign out says so even when another tab finds out first', async ({ page, context }) => {
    await openMyLessons(page)
    const otherTab = await openInAnotherTab(context, '/minhas-aulas')
    await expect(otherTab.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await otherTab.evaluate(() => {
      const messages: unknown[] = []
      Object.assign(window, { messages })
      new BroadcastChannel('jandaira-session').onmessage = ({ data }) => messages.push(data)
    })
    api.loseSignOutAnswers()
    await signOutButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)

    await header(otherTab).getByRole('link', { name: /^Jandaira/ }).click()
    await expect(createAccountLink(otherTab)).toBeVisible()
    await expectSignedOut(page)
    const readMessages = () => otherTab.evaluate(() => (window as unknown as { messages: unknown[] }).messages)
    await expect.poll(readMessages).toEqual(['session-ended', 'signed-out'])
  })

  for (const path of ['/entrar', '/criar-conta']) {
    test(`a filled "${path}" becomes empty even when the answer of the sign-out is lost`, async ({ page, context }) => {
      api.endSession()
      const formTab = await openInAnotherTab(context, path)
      await expect(header(formTab).getByRole('link', { name: /^(Entrar|Criar conta)$/ })).toBeVisible()
      const fields = formTab.getByRole('main').locator('input')
      for (const field of await fields.all()) await field.fill('ana@exemplo.com')
      api.openAccount('Ana Souza')
      await openMyLessons(page)
      api.loseSignOutAnswers()
      await signOutButton(page).click()
      await expect(page.getByRole('alert')).toHaveText(SERVER)

      await header(page).getByRole('link', { name: /^Jandaira/ }).click()
      await expect(createAccountLink(page)).toBeVisible()
      for (const field of await fields.all()) await expect(field).toHaveValue('')
      await expect(formTab).toHaveURL(path)
    })
  }

  test('a tab without an open account does not empty the sign-up form of another', async ({ page, context }) => {
    api.endSession()
    const otherTab = await openInAnotherTab(context, '/criar-conta')
    await fillSignUp(otherTab, 'Bia Lima')
    await page.addInitScript(() => {
      BroadcastChannel.prototype.postMessage = () => sessionStorage.setItem('sent', 'yes')
    })
    await page.goto('/endereco-que-nao-existe')
    await expect(createAccountLink(page)).toBeVisible()
    const answered = page.waitForResponse('**/api/v1/session')
    await page.getByRole('link', { name: 'Voltar para o início' }).click()
    await answered
    await expect(createAccountLink(page)).toBeVisible()

    expect(await page.evaluate(() => sessionStorage.getItem('sent'))).toBeNull()
    await expect(otherTab.getByLabel('Seu nome')).toHaveValue('Bia Lima')
    await expect(otherTab.getByLabel('Crie uma senha')).toHaveValue('Bola#73fim')
  })

  test('the message between tabs has nothing about the person', async ({ page, context }) => {
    await openMyLessons(page)
    await page.evaluate(() => {
      const realPost = BroadcastChannel.prototype.postMessage
      BroadcastChannel.prototype.postMessage = function (message) {
        sessionStorage.setItem('sent', JSON.stringify([this.name, message]))
        realPost.call(this, message)
      }
    })
    await openInAnotherTab(context, '/')
    await signOutButton(page).click()
    await expectSignedOut(page)
    expect(await page.evaluate(() => sessionStorage.getItem('sent'))).toBe('["jandaira-session","signed-out"]')
  })
})

test.describe('E01-REQ-10: nothing stays in the device', () => {
  test('cookies and storage have nothing about the account', async ({ page, context }) => {
    await openMyLessons(page)
    await signOutButton(page).click()
    await expectSignedOut(page)
    const stored = await page.evaluate(async () => ({
      local: { ...localStorage },
      session: Object.keys(sessionStorage).filter((key) => !key.startsWith('react-router')),
      everything: JSON.stringify({ ...sessionStorage }),
      databases: (await indexedDB.databases()).map(({ name }) => name),
      caches: await caches.keys(),
    }))
    expect(stored.local).toEqual(onlyTheMark)
    expect(stored).toMatchObject({ session: [], databases: [], caches: [] })
    expect(stored.everything).not.toContain('Ana')
    expect(await context.cookies()).toEqual([])
  })

  test('"back" does not show a page of the account', async ({ page }) => {
    await page.goto('/')
    await myLessonsLink(page).click()
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await header(page).getByRole('link', { name: /^Jandaira/ }).click()
    await expect(page).toHaveURL('/')
    await signOutButton(page).click()
    await expectSignedOut(page)

    const readShown = await recordEverythingShown(page)
    await page.goBack()
    await expectSignedOut(page)
    expect(await readShown()).not.toMatch(/Ana|Minhas aulas/)
  })

  test('"back" after another site does not show a page of the account', async ({ page }) => {
    await openMyLessons(page)
    await page.goto('about:blank')
    api.endSession()
    await page.addInitScript(() => {
      const shown: string[] = []
      Object.assign(window, { shown })
      new MutationObserver(() => shown.push(document.body?.innerText ?? '')).observe(document, {
        childList: true,
        subtree: true,
      })
    })
    await page.goBack()
    await expect(page).toHaveURL('/entrar?voltar=%2Fminhas-aulas')
    await expect(createAccountLink(page)).toBeVisible()
    const shown = await page.evaluate(() => (window as unknown as { shown: string[] }).shown.join('\n'))
    expect(shown).toContain('Abrindo…')
    expect(shown).not.toMatch(/Ana|Minhas aulas/)
  })

  test('a frozen page forgets the account, and asks the API when it comes back', async ({ page }) => {
    await openMyLessons(page)
    await dispatchPageTransition(page, 'pagehide')
    expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/Ana|Minhas aulas|Sair/)

    await dispatchPageTransition(page, 'pageshow')
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()

    await dispatchPageTransition(page, 'pagehide')
    api.endSession()
    const readShown = await recordEverythingShown(page)
    await dispatchPageTransition(page, 'pageshow')
    await expect(page).toHaveURL('/entrar?voltar=%2Fminhas-aulas')
    await expect(createAccountLink(page)).toBeVisible()
    expect(await readShown()).not.toMatch(/Ana|Minhas aulas/)
  })

  test('an answer that arrives while the page is frozen is discarded', async ({ page }) => {
    await page.goto('/')
    await expect(myLessonsLink(page)).toBeVisible()
    const release = api.delaySessionAnswers()
    const asked = page.waitForRequest('**/api/v1/session')
    await myLessonsLink(page).click()
    await asked
    await dispatchPageTransition(page, 'pagehide')
    const answered = page.waitForResponse('**/api/v1/session')
    release()
    await answered
    await expect(page.getByText('Abrindo…')).toBeVisible()
    await expect(page.locator('body')).not.toContainText('Ana')
  })

  test('"Criar conta" comes back empty after another site', async ({ page }) => {
    api.endSession()
    await page.goto('/criar-conta')
    await fillSignUp(page, 'Ana Souza')
    await page.goto('about:blank')
    await page.goBack()
    await expectEmptyForm(page)

    await fillSignUp(page, 'Ana Souza')
    await dispatchPageTransition(page, 'pagehide')
    await dispatchPageTransition(page, 'pageshow')
    await expectEmptyForm(page)
  })

  test('a second person sees only her own name', async ({ page }) => {
    await openMyLessons(page)
    await signOutButton(page).click()
    await expectSignedOut(page)
    const readShown = await recordEverythingShown(page)
    await createAccountLink(page).click()
    await expectEmptyForm(page)
    await fillSignUp(page, 'Bia Lima')
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await expect(page.getByText('Você entrou como Bia Lima.')).toBeVisible()
    expect(await readShown()).not.toContain('Ana')
  })
})

test.describe('E01-REQ-09: when signing out fails', () => {
  test('without internet, and then with it back', async ({ page }) => {
    await openMyLessons(page)
    await api.setOffline(true)
    await signOutButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(OFFLINE)
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
    await expect(page.getByRole('status')).toBeEmpty()

    await api.setOffline(false)
    await signOutButton(page).click()
    await expectSignedOut(page)
    await expect(page.getByText(OFFLINE)).toHaveCount(0)
  })

  test('with the API down, and then with it back', async ({ page }) => {
    await openMyLessons(page)
    api.goDown()
    await signOutButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()

    api.comeBack()
    const release = api.holdSignOuts()
    await signOutButton(page).click()
    await expect(page.getByRole('status')).toHaveText('Saindo…')
    await expect(page.getByRole('alert')).toBeEmpty()
    release()
    await expectSignedOut(page)
  })

  test('when the API never answers', async ({ page }) => {
    await page.clock.install()
    api.neverAnswerSignOuts()
    await openMyLessons(page)
    await signOutButton(page).click()
    await expect(page.getByRole('status')).toHaveText('Saindo…')
    await page.clock.runFor(20_000)
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expect(page.getByText('Você entrou como Ana Souza.')).toBeVisible()
  })

  test('the other tabs stay open', async ({ page, context }) => {
    const otherTab = await openInAnotherTab(context, '/minhas-aulas')
    await openMyLessons(page)
    api.goDown()
    await signOutButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expect(otherTab.getByText('Você entrou como Ana Souza.')).toBeVisible()
  })

  test('the message goes away in another page', async ({ page }) => {
    await openMyLessons(page)
    api.goDown()
    await signOutButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await header(page).getByRole('link', { name: /^Jandaira/ }).click()
    await expect(page).toHaveURL('/')
    await expect(page.getByText(SERVER)).toHaveCount(0)
    await expect(signOutButton(page)).toBeVisible()
  })

  test('the message is right below the header', async ({ page }) => {
    await openMyLessons(page)
    api.goDown()
    await signOutButton(page).click()
    const message = await page.getByRole('alert').boundingBox()
    const top = await header(page).boundingBox()
    const title = await page.getByRole('heading', { level: 1 }).boundingBox()
    if (!message || !top || !title) throw new Error('Cabeçalho, mensagem e título precisam estar na tela')
    expect(message.y).toBeGreaterThanOrEqual(top.y + top.height)
    expect(message.y + message.height).toBeLessThanOrEqual(title.y)
  })
})

test.describe('INV-2: only the keyboard', () => {
  test('reaches "Sair", signs out and reaches "Entrar"', async ({ page }) => {
    await openMyLessons(page)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(myLessonsLink(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(signOutButton(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(signedOutTitle(page)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('main').getByRole('link', { name: 'Entrar' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/entrar')
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  })

  test('the focus stays on "Sair" when it fails', async ({ page }) => {
    await openMyLessons(page)
    // A área do aviso já existe antes da falha; sem isso, alguns leitores de tela não a anunciam.
    await expect(page.getByRole('alert')).toBeEmpty()
    api.goDown()
    await signOutButton(page).focus()
    await page.keyboard.press('Space')
    await expect(page.getByRole('alert')).toHaveText(SERVER)
    await expect(signOutButton(page)).toBeFocused()
  })
})
