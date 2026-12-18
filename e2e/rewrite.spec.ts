import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function openRewrite(page: Page) {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Rewrite', exact: true }).check()
  await expect(page.locator('#rewrite-view')).toBeVisible()
  await expect(page.locator('#plot')).toBeHidden()
}

test('rewrite view shows editable rules and binary dot stacks with exact values', async ({ page }) => {
  await openRewrite(page)
  await expect(page.locator('#rewrite-rules')).toHaveValue(/ad -> d[\s\S]*cg -> cab/)
  await page.locator('#rewrite-start').fill('6')
  await page.locator('#rewrite-run').click()
  const first = page.locator('.rewrite-row').first()
  await expect(first).toHaveAttribute('data-string', 'cbad')
  await expect(first).toHaveAttribute('data-value', '6')
  await expect(first.locator('.rewrite-digit')).toHaveCount(2)
  await expect(first.locator('.rewrite-digit[data-digit="1"] .upper')).toHaveClass(/lit/)
  await expect(first.locator('.rewrite-digit[data-digit="0"] .lower')).toHaveClass(/lit/)
  await expect(first.locator('.rewrite-digit[data-base="2"] .rewrite-dot')).toHaveCount(4)
  await page.locator('#rewrite-next').click()
  await expect(page.locator('#rewrite-position')).toHaveText('Step 1 of 9')
  await expect(page.locator('.rewrite-row.selected')).toHaveAttribute('data-value', '3')
})

test('base 3 uses taller ternary stacks and mixed mode preserves the value', async ({ page }) => {
  await openRewrite(page)
  await page.locator('#rewrite-start').fill('6')
  await page.getByRole('radio', { name: 'Base 3', exact: true }).check()
  const first = page.locator('.rewrite-row').first()
  await expect(first).toHaveAttribute('data-string', 'caed')
  await expect(first.locator('.rewrite-digit[data-base="3"]')).toHaveCount(1)
  await expect(first.locator('.rewrite-digit[data-base="3"] .rewrite-dot')).toHaveCount(3)
  await expect(first.locator('.rewrite-digit[data-base="3"] .bottom')).toHaveClass(/lit/)
  await page.getByRole('radio', { name: 'Mixed', exact: true }).check()
  await expect(first).toHaveAttribute('data-value', '6')
})

test('grouping combines consecutive applications and validation recovers', async ({ page }) => {
  await openRewrite(page)
  await page.locator('#rewrite-start').fill('caaad')
  await page.locator('#rewrite-rules').fill('ad -> d')
  await page.locator('#rewrite-run').click()
  await expect(page.locator('.rewrite-row')).toHaveCount(4)
  await page.locator('#group-rules').check()
  await expect(page.locator('.rewrite-row')).toHaveCount(2)
  await expect(page.locator('.rewrite-row').nth(1)).toHaveAttribute('data-applications', '3')
  await page.locator('#rewrite-rules').fill('not a rule')
  await page.locator('#rewrite-run').click()
  await expect(page.locator('#rewrite-error')).toBeVisible()
  await page.locator('#rewrite-reset').click()
  await expect(page.locator('#rewrite-error')).toBeHidden()
  await expect(page.locator('#rewrite-rules')).toHaveValue(/ad -> d[\s\S]*cg -> cab/)
})
