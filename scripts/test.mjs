import { chromium } from 'playwright-core'

const BASE = 'http://localhost:5173'
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}${extra ? ` (${extra})` : ''}`)
}

// 1. Live simulation
await page.goto(BASE + '/monitoring', { waitUntil: 'load' })
await page.waitForTimeout(1200)
const card = page.locator('button', { hasText: 'Titik 1' }).first()
const before = await card.innerText()
await page.waitForTimeout(5500)
const after = await card.innerText()
check('Sensor realtime berubah', before !== after, `${before.split('\n')[2]} → ${after.split('\n')[2]}`)

// 2. Basemap toggle
await page.goto(BASE + '/', { waitUntil: 'load' })
await page.waitForTimeout(1500)
await page.getByRole('button', { name: 'Peta', exact: true }).click()
await page.waitForTimeout(800)
const tile = await page.locator('.leaflet-tile').first().getAttribute('src')
check('Toggle basemap ke Peta', tile?.includes('cartocdn') ?? false, tile?.slice(0, 48))

// 3. Peta horizon
await page.goto(BASE + '/peta', { waitUntil: 'load' })
await page.waitForTimeout(2500)
await page.getByText('Target aktif').first().waitFor({ timeout: 25000 }).catch(() => {})
const haBefore = await page.locator('main').innerText()
await page.getByRole('button', { name: 'Mingguan', exact: true }).click()
await page.waitForTimeout(6000)
const haAfter = await page.locator('main').innerText()
check('Tab horizon mengubah data', haBefore !== haAfter)
const scoreCell = await page.locator('tbody tr').first().innerText()
check('Tabel kecamatan terisi', scoreCell.includes('S1') || scoreCell.includes('S2'), scoreCell.split('\n')[0])

// 4. Klik baris kecamatan memfokuskan peta
await page.locator('tbody tr', { hasText: 'Penebel' }).first().click()
await page.waitForTimeout(900)
check('Klik baris kecamatan', await page.getByText('Reset fokus').isVisible())

// 5. Monitoring select node
await page.goto(BASE + '/monitoring', { waitUntil: 'load' })
await page.waitForTimeout(1200)
await page.locator('button', { hasText: 'Titik 3' }).first().click()
await page.waitForTimeout(600)
check('Pilih node sensor', (await page.locator('main').innerText()).includes('Riwayat Sensor — Titik 3'))

// 6. Riwayat search + modal
await page.goto(BASE + '/riwayat', { waitUntil: 'load' })
await page.waitForTimeout(800)
await page.getByPlaceholder('Cari riwayat…').fill('baterai')
await page.waitForTimeout(400)
const rows = await page.locator('tbody tr').count()
check('Pencarian riwayat', rows >= 1 && rows < 10, `${rows} baris`)
await page.locator('tbody tr').first().click()
await page.waitForTimeout(400)
check('Modal detail riwayat', await page.getByText('Detail kejadian').isVisible())

// 7. Settings save + threshold propagates
await page.goto(BASE + '/pengaturan', { waitUntil: 'load' })
await page.getByRole('button', { name: 'Ambang Batas' }).click()
await page.waitForTimeout(300)
const numberInputs = page.locator('input[type="number"]')
await numberInputs.first().fill('30')
await page.getByRole('button', { name: 'Simpan perubahan' }).click()
await page.waitForTimeout(500)
check('Simpan pengaturan + toast', (await page.locator('body').innerText()).includes('Pengaturan disimpan'))
await page.getByRole('link', { name: 'Monitoring IoT' }).click()
await page.waitForTimeout(1200)
check('Ambang baru terpakai', (await page.locator('main').innerText()).includes('Ambang kritis 30%'))

// 8. Notifications dropdown
await page.getByRole('button', { name: 'Notifikasi' }).click()
await page.waitForTimeout(300)
check('Dropdown notifikasi', await page.getByText('Tandai dibaca').isVisible())

// 9. Mobile menu navigation
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
mobile.on('pageerror', (e) => errors.push('mobile: ' + e.message))
await mobile.goto(BASE + '/', { waitUntil: 'load' })
await mobile.waitForTimeout(800)
await mobile.getByRole('button', { name: 'Buka menu' }).click()
await mobile.waitForTimeout(300)
await mobile.getByRole('link', { name: 'Peta Prediksi' }).click()
await mobile.waitForTimeout(800)
check('Menu mobile + navigasi', mobile.url().endsWith('/peta'))

await browser.close()
console.log('\nErrors:', errors.length ? errors : 'none')
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
if (failed.length) process.exitCode = 1
