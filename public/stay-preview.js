// Read only the displayed dates and prices. Neither preview writes form values
// or sends a request. Keep arithmetic in cents and home-local calendar days.
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const money = cents => usd.format(cents / 100)
const day = 86_400_000
const previousNight = ms => new Date(ms - day).toISOString().slice(0, 10)
const nights = count => `${count} ${count === 1 ? 'night' : 'nights'}`

function cents(value) {
  if (!/^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(value)) return null
  const [whole, part = ''] = value.split('.')
  const amount = Number(whole + part.padEnd(2, '0'))
  return Number.isSafeInteger(amount) ? amount : null
}

function show(panel, ...lines) {
  panel.querySelector('[aria-live]').replaceChildren(...lines.map(text => {
    const p = document.createElement('p')
    p.textContent = text
    return p
  }))
}

for (const panel of document.querySelectorAll('[data-pet-estimate]')) {
  const input = panel.querySelector('input')
  const taxes = JSON.parse(panel.dataset.taxes)
  function estimate() {
    if (!input.value && !input.validity.badInput) return show(panel)
    const fee = cents(input.value)
    if (fee === null || !input.validity.valid) return show(panel, 'Enter a non-negative pet fee with at most two decimal places.')
    const base = Number(panel.dataset.petEstimate) + fee
    if (base > 99_999_999) return show(panel, 'This estimate exceeds the quote limit.')
    let total = base
    // Like a fresh quote, round each tax on the full subtotal, not on the increase alone.
    const lines = taxes.map(([label, bps]) => {
      const amount = Math.floor((base * bps + 5000) / 10000)
      total += amount
      return `${label} (${bps / 100}%) +${money(amount)}`
    })
    if (total > 99_999_999) return show(panel, 'This estimate exceeds the quote limit.')
    show(panel, `Pet fee ${money(fee)} once · rent and fees ${money(base)}.`,
      ...lines, `Estimated total with pet ${money(total)} USD.`)
  }
  input.addEventListener('input', estimate)
  estimate()
}

for (const panel of document.querySelectorAll('[data-amendment-preview]')) {
  const { form } = panel
  const { start, end, propertyId, rentDollars, feesDollars, taxDollars } = form.elements
  const amounts = [rentDollars, feesDollars, taxDollars]
  const fields = [start, end, propertyId, ...amounts]
  const labels = ['Rent', 'Fees', 'Tax']
  const original = amounts.map(input => cents(input.defaultValue))
  const count = (Date.parse(end.defaultValue) - Date.parse(start.defaultValue)) / day
  const priced = panel.dataset.priced === 'true'
  const sum = values => values.reduce((a, b) => a + b, 0)
  let shownValues

  const details = panel.closest('details')
  const summary = details?.querySelector(':scope > summary')
  const status = document.createElement('span')
  // Keep the visible status in the disclosure's accessible name.
  status.setAttribute('aria-live', 'polite')
  status.setAttribute('aria-atomic', 'true')
  summary?.append(' ', status)

  // Back may already have restored a proposal. Look up the saved option by ID.
  const currentHome = [...propertyId.options].find(option =>
    option.value && option.value === panel.dataset.amendmentPreview
  )?.label

  function homeAndDateEdits() {
    return {
      home: propertyId.value !== panel.dataset.amendmentPreview,
      arrival: start.value !== start.defaultValue,
      checkout: end.value !== end.defaultValue,
    }
  }

  function showFoldedStatus({ home, arrival, checkout }) {
    if (!summary) return
    let text = ''
    if (!details.open) {
      const dates = arrival || checkout
      if (home && dates) text = 'Unsaved home and date changes'
      else if (home) text = 'Unsaved home change'
      else if (dates) text = 'Unsaved date change'
    }
    if (status.textContent === text) return
    status.className = text ? 'chip chip-wait' : ''
    status.textContent = text
  }
  details?.addEventListener('toggle', () => showFoldedStatus(homeAndDateEdits()))

  function preview() {
    shownValues = fields.map(field => field.value)
    const edits = homeAndDateEdits()
    showFoldedStatus(edits)
    const lines = []
    if (currentHome) lines.push(`${edits.home ? 'Current home' : 'Home unchanged'} · ${currentHome}`)
    else lines.push('Current home not listed.')
    if (edits.home) {
      const proposedHome = propertyId.selectedOptions[0]
      if (proposedHome?.value) lines.push(`Proposed home · ${proposedHome.label}`, 'Check its dates and agreed terms.')
      else lines.push('Choose a home to compare.')
    }
    const next = (end.valueAsNumber - start.valueAsNumber) / day
    if (!Number.isInteger(next) || next < 1) return show(panel, ...lines, 'Choose a checkout after arrival to preview the change.')
    if (edits.arrival) lines.push(`Arrival ${start.defaultValue} → ${start.value}.`)
    if (edits.checkout) {
      lines.push(`Checkout ${end.defaultValue} → ${end.value}.`)
      if (!edits.arrival) {
        const later = next > count
        const first = later ? end.defaultValue : end.value
        const last = previousNight(later ? end.valueAsNumber : Date.parse(end.defaultValue))
        lines.push(`${later ? 'Adds' : 'Removes'} ${first === last ? 'the night of ' + first : 'nights ' + first + ' through ' + last}.`)
      }
    }
    lines.push(`${next === count ? '' : nights(count) + ' → '}${nights(next)} · last night ${previousNight(end.valueAsNumber)}. The preview does not move a turnover.`)

    const proposed = amounts.map(input => cents(input.value))
    if (proposed.includes(null) || amounts.some(input => !input.validity.valid) || !Number.isSafeInteger(sum(proposed))) {
      return show(panel, ...lines, 'Check rent, fees and tax. Use non-negative amounts with at most two decimal places.')
    }
    const changed = proposed.some((value, i) => value !== original[i])
    if (!priced) lines.push('No agreed price on file.')
    if (changed) {
      const before = priced ? money(sum(original)) + ' → ' : ''
      const changes = proposed.map((value, i) => {
        const from = priced && value !== original[i] ? money(original[i]) + ' → ' : ''
        return `${labels[i]} ${from}${money(value)}${priced && !from ? ' unchanged' : ''}`
      })
      lines.push(changes.join(' · '), `Proposed total ${before}${money(sum(proposed))}.`)
    } else if (priced) {
      lines.push(`Rent, fees and tax unchanged · ${money(sum(original))} total.`)
    }
    show(panel, ...lines)
  }
  for (const field of fields) field.addEventListener('input', preview)
  form.addEventListener('reset', () => setTimeout(preview, 0))
  // Back can restore fields without firing input, even on a fresh document.
  // Wait for restoration and avoid announcing an unchanged preview again.
  window.addEventListener('pageshow', () => requestAnimationFrame(() => {
    if (fields.some((field, i) => field.value !== shownValues[i])) preview()
  }))
  preview()
}
