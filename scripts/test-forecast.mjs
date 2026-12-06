// Verify target-date future forecasting on /peta end-to-end.
// Requires: npm run dev running + npm run ml:forecast-api running (CORS added).
import { chromium } from 'playwright-core'

const BASE = 'http://localhost:5173'
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('503')) errors.push(m.text())
})

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}${extra ? ` (${extra})` : ''}`)
}

await page.goto(BASE + '/peta', { waitUntil: 'load' })
await page.waitForTimeout(2200)

// The page must open on a future target, not on an observation/base date.
const autoFuture = await page
  .getByText('Target aktif')
  .first()
  .waitFor({ timeout: 25000 })
  .then(() => true)
  .catch(() => false)
check('Prediksi future dimuat otomatis', autoFuture)

// Target-date control must be visible (not a base/observation date picker).
const ctrlVisible = await page.getByText('Prediksi target').isVisible().catch(() => false)
check('Kontrol Prediksi target tampil', ctrlVisible)

const targetInput = page.getByLabel('Tanggal target prediksi')
const min = await targetInput.getAttribute('min')
const max = await targetInput.getAttribute('max')
check('Rentang target masa depan Des 2026–Nov 2027', min === '2026-12-01' && max === '2027-11-30', `${min}..${max}`)

// Forecast an explicit future target date.
await targetInput.fill('2027-02-28')
await page.getByRole('button', { name: 'Prediksi tanggal ini' }).click()
await page.waitForTimeout(10000)

const body = await page.locator('main').innerText()
check('Target aktif terpakai', body.includes('Target aktif'))
check('Label target 28 Feb 2027 tampil', body.includes('28 Feb 2027'))
check('Periode proyeksi future tampil', /Periode:.*1 Des 2026.*28 Feb 2027/.test(body))
check('Model horizon terdekat tampil (Ridge 90)', body.includes('Ridge 90 hari'))
check('Metrik uji 90 hari tampil (R² 0,684)', body.includes('R² 0,684'))
check('Tidak ada NaN/undefined pada metrik', !/NaN|undefined/.test(body))

// Preset 6 bulan -> Ridge 180.
await page.getByRole('button', { name: '+6 bulan', exact: true }).click()
await page.waitForTimeout(10000)
const six = await page.locator('main').innerText()
check('Preset 6 bulan -> target 29 Mei 2027', six.includes('29 Mei 2027'))
check('Metrik 180 hari tampil (R² 0,398)', six.includes('R² 0,398'))

// Preset 1 tahun -> annual scenario, explicitly no independent annual skill.
await page.getByRole('button', { name: '+1 tahun', exact: true }).click()
await page.waitForTimeout(10000)
const annual = await page.locator('main').innerText()
check('Preset 1 tahun -> target 30 Nov 2027', annual.includes('30 Nov 2027'))
check('Skenario tahunan disklaim eksplisit', annual.includes('Skenario tahunan'))
check('Tidak ada NaN/undefined pada skenario tahunan', !/NaN|undefined/.test(annual))
await page.screenshot({ path: 'qa/peta-forecast.png', fullPage: true })

// If the local API is down, the bundled preset file must answer with the
// nearest trained target and say so instead of silently showing another date.
await page.route('http://127.0.0.1:8899/**', (route) =>
  route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"down"}' }),
)
await targetInput.fill('2027-01-15')
await page.getByRole('button', { name: 'Prediksi tanggal ini' }).click()
await page.waitForTimeout(4000)
const fallback = await page.locator('main').innerText()
check(
  'Fallback preset terdekat saat API mati',
  fallback.includes('Preset terdekat') && fallback.includes('29 Jan 2027'),
)

// Show errors
console.log('\nErrors:', errors.length ? errors : 'none')
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
await browser.close()
process.exitCode = failed.length ? 1 : 0
