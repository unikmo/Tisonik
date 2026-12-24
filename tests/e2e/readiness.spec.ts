import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const publicRoutes = [
  '/',
  '/passenger-experience/',
  '/crew-recognition/',
  '/service-recovery/',
  '/engagement/',
  '/ancillary-revenue/',
  '/integration/',
  '/pilot/',
  '/hotels/',
  '/resort-live-demo/',
  '/resort-pilot/',
  '/resort-guest-engagement-software/',
  '/hotel-service-recovery-software/',
  '/resort-upselling-software/',
  '/hotel-ancillary-revenue-software/',
  '/resort-experience-discovery/',
  '/hotel-guest-rating-software/',
]

for (const route of publicRoutes) test(`${route} has no serious accessibility or overflow defects`, async ({ page }) => {
  await page.goto(route)
  await expect(page.locator('main')).toBeVisible()
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const material = results.violations.filter(item => item.impact === 'serious' || item.impact === 'critical')
  expect(material, material.map(item => `${item.id}: ${item.help}`).join('\n')).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true)
})

test('executive carousel exposes all product steps and one pilot destination', async ({ page }) => {
  await page.goto('/product-app/')
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveCount(14)
  for (let index = 0; index < 14; index++) {
    await tabs.nth(index).click({ force: true })
    await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true')
  }
  await expect(page.getByRole('heading', { name: /Departure – The Keepsake/i })).toHaveCount(0)
  await tabs.nth(10).click({ force: true })
  await expect(page.getByRole('heading', { name: /Departure – The Keepsake/i })).toBeVisible()
  await expect(page.getByRole('link', { name: /request a pilot/i }).first()).toHaveAttribute('href', '/pilot/#contact')
})

test('pilot form is labelled, first-party and keyboard reachable', async ({ page }) => {
  await page.goto('/pilot/#contact')
  await expect(page.getByLabel('Work email')).toBeVisible()
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Cruise line or company')).toBeVisible()
  await expect(page.getByRole('button', { name: /request a pilot conversation/i })).toBeEnabled()
  await expect(page.locator('form.pilot-contact-form')).not.toHaveAttribute('action', /formsubmit/i)
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
})

test('resort pillar contains no unapproved hotel-chain logos or affiliations', async ({ page }) => {
  await page.goto('/hotels/')
  const body = await page.locator('body').innerText()
  for (const unapprovedBrand of ['Atlantis', 'RIU', 'Barceló', 'Iberostar', 'Secrets']) expect(body).not.toContain(unapprovedBrand)
  await expect(page.getByRole('heading', { level: 1, name: /Transform guest experiences/i })).toBeVisible()
})

test('resort pillar makes ancillary revenue opportunity explicit', async ({ page }) => {
  await page.goto('/hotels/#revenue')
  await expect(page.getByText('More of the stay can become bookable.')).toBeVisible()
  for (const opportunity of ['Spa & wellness', 'Speciality dining', 'Excursions', 'Cabanas & daybeds', 'Private transfers', 'Celebrations', 'Watersports']) await expect(page.getByText(opportunity, { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /ancillary revenue use case/i })).toHaveAttribute('href', '/hotel-ancillary-revenue-software/')
})

test('resort rating demo shows only words, one tap per area', async ({ page }) => {
  await page.goto('/resort-live-demo/')
  await page.getByRole('button', { name: /2 · Stay rating/i }).click()
  for (const word of ['Poor', 'Fair', 'Okay', 'Great', 'Superb']) await expect(page.getByRole('button', { name: word }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Rate \d+ out of 10/ })).toHaveCount(0)
  await page.getByRole('group', { name: 'Reception' }).getByRole('button', { name: 'Fair' }).click()
  await expect(page.getByText('Thank you. We have told the team so they can put it right today.')).toBeVisible()
})

test('hotel pages open the hotel site with or without the trailing slash', async ({ page }) => {
  for (const route of ['/hotels', '/hotels/', '/hotel-guest-rating-software']) {
    await page.goto(route)
    await expect(page.getByRole('link', { name: 'Tisonik resorts home' }).or(page.getByRole('link', { name: /TISONIK/ })).first()).toBeVisible()
    await expect(page.getByText('Tisonik helps cruise lines')).toHaveCount(0)
  }
})

test('resort rating copy says ratings are private to the hotel team', async ({ page }) => {
  await page.goto('/hotel-guest-rating-software/')
  await expect(page.getByText(/one tap per area/i).first()).toBeVisible()
  await expect(page.getByText(/does not publish them/i).first()).toBeVisible()
  await expect(page.getByText(/go public|participation means publication/i)).toHaveCount(0)
})

test('resort live demo uses a clear three-step buyer flow', async ({ page }) => {
  await page.goto('/resort-live-demo/')
  await expect(page.getByRole('button', { name: /1 · Guest journey/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /2 · Stay rating/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /3 · Resort team/i })).toBeVisible()
  await page.getByRole('button', { name: /3 · Resort team/i }).click()
  await expect(page.getByText(/Ancillary revenue/).first()).toBeVisible()
})

test('PlanetHike is the public operator identity and the service-recovery image is replaced', async ({ page }) => {
  const legacyBrand = ['TS', 'quare'].join('')
  for (const route of ['/', '/hotels/', '/resort-pilot/', '/imprint/', '/privacy/', '/terms/', '/cookies/']) {
    await page.goto(route)
    expect(await page.locator('body').innerText()).not.toContain(legacyBrand)
  }
  await page.goto('/imprint/')
  await expect(page.getByText('PlanetHike OÜ', { exact: true }).first()).toBeVisible()
  await expect(page.getByText(/Järvevana tee 9/).first()).toBeVisible()
  await expect(page.getByText(/11314 Tallinn, Estonia/).first()).toBeVisible()
  await page.goto('/hotels/')
  const recoveryImage = page.locator('.resort-feature').filter({ hasText: 'SERVICE RECOVERY' }).locator('img')
  await expect(recoveryImage).toHaveAttribute('src', /photo-1759143545924-beb85b33c0f1/)
  expect(await recoveryImage.getAttribute('src')).not.toContain('photo-1776977507261-81e4ab0dd806')
})

test('resort pilot form uses the existing first-party enquiry endpoint', async ({ page }) => {
  await page.goto('/resort-pilot/#contact')
  await expect(page.getByLabel('Work email')).toBeVisible()
  await expect(page.getByLabel('Property or hotel group')).toBeVisible()
  await expect(page.locator('form.resort-contact-form')).not.toHaveAttribute('action', /formsubmit/i)
  await expect(page.getByRole('button', { name: /request a live demo or pilot/i })).toBeEnabled()
})

test('offline shell keeps a previously visited public page available', async ({ page, context }) => {
  await page.goto('/?offline-test=1')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForTimeout(500)
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('main')).toBeVisible()
  await context.setOffline(false)
})

test('focused cruise offer has only two product outcomes and an illustrative inbox', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: /Catch onboard friction/i })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: /ancillary revenue|engagement|passenger experience/i })).toHaveCount(0)
  const demo = page.locator('#guest-flow')
  await demo.getByRole('button', { name: 'Cabin comfort' }).click()
  await demo.getByRole('button', { name: 'Send privately' }).click()
  await expect(demo.getByText(/Example: your concern is in the guest-relations queue/)).toBeVisible()
  await demo.getByRole('button', { name: 'Acknowledge example' }).click()
  await expect(demo.getByText('ACKNOWLEDGED', { exact: true })).toBeVisible()
  await demo.getByRole('button', { name: 'Thank crew' }).click()
  await demo.getByRole('button', { name: 'Dining team' }).click()
  await demo.getByRole('button', { name: 'Send thanks' }).click()
  await expect(demo.getByText(/Example: your appreciation has been recorded/)).toBeVisible()
  await expect(page.getByRole('link', { name: /Explore UNIKMO/ })).toHaveAttribute('href','https://unikmo.com/hotels')
  await page.goto('/pilot/')
  await expect(page.getByText('$3,500',{exact:true})).toBeVisible()
  await expect(page.getByLabel('Work email')).toBeVisible()
})
