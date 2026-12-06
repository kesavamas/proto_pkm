import { chromium } from 'playwright-core'
import fs from 'node:fs'

const BASE = 'http://localhost:5173'
const OUT = 'qa'
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
})

const errors = []

async function shot(page, name, fullPage = true) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage })
  console.log('saved', name)
}

const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } })
desktop.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`[console] ${msg.text()}`)
})
desktop.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`))

const pages = [
  ['beranda', '/'],
  ['peta', '/peta'],
  ['kalender', '/kalender'],
  ['monitoring', '/monitoring'],
  ['riwayat', '/riwayat'],
  ['pengaturan', '/pengaturan'],
]

for (const [name, path] of pages) {
  await desktop.goto(BASE + path, { waitUntil: 'load' })
  await desktop.waitForTimeout(name === 'peta' || name === 'beranda' ? 4200 : 1800)
  await shot(desktop, name)
}

// Machine-learning tab of Pengaturan.
await desktop.goto(BASE + '/pengaturan', { waitUntil: 'load' })
await desktop.waitForTimeout(1200)
await desktop.getByRole('button', { name: 'Model Machine Learning' }).click()
await desktop.waitForTimeout(700)
await shot(desktop, 'pengaturan-model')

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
mobile.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`[mobile console] ${msg.text()}`)
})
mobile.on('pageerror', (err) => errors.push(`[mobile] ${err.message}`))
for (const [name, path] of pages) {
  await mobile.goto(BASE + path, { waitUntil: 'load' })
  await mobile.waitForTimeout(name === 'peta' || name === 'beranda' ? 4200 : 1800)
  await shot(mobile, `${name}-mobile`)
}

await browser.close()
fs.writeFileSync(`${OUT}/errors.txt`, errors.join('\n'))
console.log('errors', errors.length)
