const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const html = fs.readFileSync(__dirname + '/index.html', 'utf8')

async function check(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 768 })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.setContent(html)
  const button = name => page.getByRole('button', { name, exact: true })
  const press = target => width < 768 ? target.tap() : target.click()
  if (width === 390) {
    await press(button('Usar modo claro'))
    await page.locator('.profile select').selectOption('Barbeiro')
  }
  assert.equal(await page.locator('.nextLine time').innerText(), '14:00')
  await press(button('Agenda'))
  const days = page.locator('.agendaDays button[data-day]')
  assert.equal(await days.count(), 7, 'A agenda deve mostrar sete dias')
  const selected = async expected => {
    const marked = page.locator('.agendaDays [aria-pressed=true]')
    assert.equal(await marked.count(), 1)
    assert.equal(await marked.getAttribute('data-day'), String(expected))
    assert.equal(await page.evaluate(() => day), expected)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await selected(0)
  await page.evaluate(() => document.fonts.ready)
  assert(await page.locator('.booking strong').evaluateAll(times => times.every(t => {
    const range = document.createRange()
    range.selectNodeContents(t)
    return range.getClientRects().length === 1
  })), 'Os horários devem caber em uma linha')
  await press(button('Próxima semana'))
  await selected(7)
  await press(button('Semana anterior'))
  await selected(0)
  const anotherDay = page.locator('.agendaDays button[data-day]:not([data-day="0"])').first()
  const offset = Number(await anotherDay.getAttribute('data-day'))
  await press(anotherDay)
  await selected(offset)
  await press(button('Voltar para hoje'))
  await selected(0)

  await press(button('Bloquear horário'))
  const interval = async (start, end) => {
    await page.fill('#eqStart', start)
    await page.fill('#eqEnd', end)
    await press(button('Confirmar bloqueio'))
  }
  await interval('15:00', '15:20')
  assert.match(await page.innerText('#eqError'), /reserva/)
  await interval('15:50', '16:10')
  const checkOrder = async () => {
    const rows = await page.locator('.booking:visible, .pauseRow:visible').allInnerTexts()
    const pause = rows.findIndex(t => t.includes('15:50'))
    assert(pause > 0)
    assert.match(rows[pause - 1], /15:00/)
    assert.match(rows[pause], /16:10/)
    assert.match(rows[pause + 1], /16:50/)
  }
  await checkOrder()
  await press(button('Hoje'))
  await checkOrder()
  await press(button('Agenda'))
  await press(button('Liberar'))
  assert.equal(await page.evaluate(() => blocks.length), 1)
  await press(button('Confirmar liberação'))
  assert.equal(await page.locator('.pauseRow').count(), 0)
  assert.equal(await page.evaluate(() => blocks.length), 0)

  // Limpa os dados fictícios apenas nesta página isolada.
  await page.evaluate(() => { bookings.length = 0; render() })
  assert.equal(await page.locator('.booking').count(), 0)
  assert.match(await page.innerText('main'), /nenhum agendamento|sem horários|sem agendamentos|agenda livre/i)
  await press(button('Hoje'))
  assert.equal(await page.locator('.nextLine').count(), 0)
  assert.match(await page.innerText('main'), /sem atendimentos|agenda em dia|sem agendamentos|agenda livre/i)
  assert(await button('Novo horário').isEnabled())
  assert.deepEqual(errors, [])
  await page.close()
}

;(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium' })
  try {
    for (const [width, height] of [[320, 640], [390, 844], [1366, 768]]) {
      await check(browser, width, height)
      console.log('Agenda e Hoje OK', width, height)
    }
  } finally {
    await browser.close()
  }
})()
