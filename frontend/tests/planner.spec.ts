import { test, expect } from '@playwright/test'

test('route selection, all 49 local forecast frames, and checkpoint details', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.locator('.endpoint')).toHaveCount(2)
  await expect(page.getByRole('button', { name: /Recommended/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: /R1 Via I-65/ }).click()
  await expect(page.getByText('R1 · Via I-65', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Show all 9 checkpoints' }).click()
  await page.getByRole('button', { name: 'Mile 50', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Mile 50')
  const outbound: string[] = []
  page.on('request', (req) => {
    if (req.resourceType() === 'xhr' || req.resourceType() === 'fetch') outbound.push(req.url())
  })
  const slider = page.getByRole('slider')
  await slider.focus()
  for (let hour = 1; hour <= 48; hour++) {
    await slider.press('ArrowRight')
    await expect(slider).toHaveValue(String(hour))
  }
  expect(outbound).toEqual([])
  await page.getByRole('button', { name: 'Weather layer' }).click()
  await expect(page.getByRole('button', { name: 'Weather layer' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await page.getByRole('button', { name: 'Methodology' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('mobile layout keeps the example visible during failed live requests', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('.endpoint')).toHaveCount(2)
  expect((await page.locator('.maplibregl-canvas').boundingBox())?.height).toBeGreaterThan(250)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.route('**/api/trips/plan', (r) =>
    r.fulfill({
      status: 503,
      json: { error: 'Weather forecast is unavailable. Please try again shortly.' },
    }),
  )
  await page.getByRole('button', { name: 'Plan a trip' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Compare live routes' }).click()
  await expect(page.getByRole('alert')).toContainText('Weather forecast is unavailable')
  await expect(page.getByText('Example trip', { exact: true })).toBeVisible()
})

test('resolves ambiguous places and submits the chosen coordinates and load', async ({ page }) => {
  await page.goto('/')
  await page.route('**/api/places?*', (r) =>
    r.fulfill({
      json: {
        places: [
          { label: 'Springfield, IL', point: [-89.65, 39.8], zone: 'America/Chicago' },
          { label: 'Springfield, MO', point: [-93.3, 37.2], zone: 'America/Chicago' },
        ],
      },
    }),
  )
  let input: Record<string, unknown> = {}
  await page.route('**/api/trips/plan', (r) => {
    input = r.request().postDataJSON()
    return r.fulfill({ status: 422, json: { error: 'Test route is unavailable.' } })
  })
  await page.getByRole('button', { name: 'Plan a trip' }).click()
  await page.getByLabel('Origin', { exact: true }).fill('Springfield')
  await page.getByRole('button', { name: 'Springfield, IL' }).click()
  await page.getByLabel('Cargo weight (lb)').fill('40001')
  await page.getByLabel('Checkpoint spacing').selectOption('10')
  await page.getByRole('button', { name: 'Compare live routes' }).click()
  await expect(page.getByRole('alert')).toContainText('Test route')
  expect(input).toMatchObject({ origin: { point: [-89.65, 39.8] }, load: 40001, spacing: 10 })
})

test('renders an unrankable live result without recommending a blocked route', async ({ page }) => {
  await page.goto('/')
  const response = await page.request.get('/example.json')
  const example = await response.json()
  const route = { ...example.routes[0], status: 'blocked' }
  await page.route('**/api/trips/plan', async (r) =>
    r.fulfill({
      json: {
        ...example,
        source: 'live',
        created: new Date().toISOString(),
        routes: [route],
        recommended: null,
        reason: 'Every route has a No Travel checkpoint or incomplete weather coverage.',
      },
    }),
  )
  await page.getByRole('button', { name: 'Plan a trip' }).click()
  await page.getByRole('button', { name: 'Compare live routes' }).click()
  await expect(page.getByText('Live forecast', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No eligible route' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Recommended/ })).toHaveCount(0)
  await expect(page.getByText('The routing provider returned 1 distinct route.')).toBeVisible()
})
