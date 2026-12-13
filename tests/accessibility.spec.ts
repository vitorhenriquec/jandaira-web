import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Toda página nova entra nesta lista.
const pages = [
  { path: '/', title: 'Início | Jandaira' },
  { path: '/endereco-que-nao-existe', title: 'Página não encontrada | Jandaira' },
]

for (const { path, title } of pages) {
  test.describe(path, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveTitle(title)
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

    test('links and buttons are at least 44 px tall', async ({ page }) => {
      const targets = page.locator('a:not(.skip-link), button')
      for (const target of await targets.all()) {
        expect((await target.boundingBox())?.height, await target.innerText()).toBeGreaterThanOrEqual(44)
      }
    })
  })
}

test('the keyboard reaches the content on the first Tab', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  const skipLink = page.getByRole('link', { name: 'Ir para o conteúdo' })
  await expect(skipLink).toBeFocused()
  await expect(skipLink).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})

test('changing pages moves the focus to the content', async ({ page }) => {
  await page.goto('/endereco-que-nao-existe')
  await page.getByRole('link', { name: 'Voltar para o início' }).click()
  await expect(page).toHaveTitle('Início | Jandaira')
  await expect(page.getByRole('main')).toBeFocused()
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
