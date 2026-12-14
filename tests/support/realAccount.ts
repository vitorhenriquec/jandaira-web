import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'

const PASSWORD = 'Bola#73fim'

/** ".invalid" nunca é um endereço de verdade. O README ensina a apagar estas contas. */
export const newEmail = () => `jornada-${randomUUID()}@jandaira.invalid`

/** Cria uma conta de verdade, pela tela, a partir da página inicial. */
export async function signUp(page: Page, name: string, email: string) {
  await page.goto('/')
  await page.getByRole('banner').getByRole('link', { name: 'Criar conta' }).click()
  await page.getByLabel('Seu nome').fill(name)
  await page.getByLabel('Seu e-mail').fill(email)
  await page.getByLabel('Crie uma senha').fill(PASSWORD)
  await page.getByLabel('Escreva a senha de novo').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
}
