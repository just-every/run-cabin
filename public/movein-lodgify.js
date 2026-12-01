const form = document.querySelector('[data-lodgify-upload]')
const files = form.elements.sourceFiles
const mapButton = form.querySelector('[data-lodgify-map]')
const preview = form.querySelector('button[type="submit"]')
const status = form.querySelector('[data-lodgify-status]')
const reports = form.querySelector('[data-lodgify-reports]')
const normalize = value => value.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ')

let requested = 0
let readMappings = []
function reset() {
  requested++
  readMappings = []
  reports.replaceChildren()
  status.textContent = ''
  preview.disabled = true
  mapButton.disabled = !files.files.length
}
files.addEventListener('change', reset)
reset()

function labeledSelect(parent, label, options, selected, placeholder = '') {
  const wrapper = document.createElement('label')
  wrapper.textContent = label
  const select = document.createElement('select')
  if (placeholder) select.add(new Option(placeholder, ''))
  for (const [value, text] of options) select.add(new Option(text, value))
  select.value = selected
  wrapper.append(select)
  parent.append(wrapper)
  return select
}

function renderReport(report, profiles) {
  const fieldset = document.createElement('fieldset')
  const legend = document.createElement('legend')
  legend.textContent = report.name
  fieldset.append(legend)
  const defaults = field => field.aliases.map(alias => report.columns.find(column => normalize(column) === normalize(alias))).find(Boolean) ?? ''
  const initial = profiles.filter(profile => profile.fields.filter(field => field.required).every(defaults))
    .sort((a, b) => b.fields.filter(field => field.required).length - a.fields.filter(field => field.required).length)[0]?.kind ?? ''
  const kind = labeledSelect(fieldset, 'Report type', profiles.map(profile => [profile.kind, profile.label]), initial, 'Choose a report type')
  kind.required = true
  const fields = document.createElement('div')
  fieldset.append(fields)
  let dateOrder
  let columns
  function renderColumns() {
    fields.replaceChildren()
    const profile = profiles.find(profile => profile.kind === kind.value)
    columns = new Map()
    dateOrder = undefined
    if (!profile) return
    if (profile.kind !== 'listings') dateOrder = labeledSelect(fields, 'Slash date order',
      [['dmy', 'Day / month / year'], ['mdy', 'Month / day / year']], 'dmy')
    for (const field of profile.fields) {
      const select = labeledSelect(fields, field.name, report.columns.map(column => [column, column]), defaults(field),
        field.required ? 'Choose a column' : 'Leave unmapped')
      select.required = field.required
      columns.set(field.name, select)
    }
  }
  kind.addEventListener('change', renderColumns)
  renderColumns()
  reports.append(fieldset)
  return () => ({ file: report.name, kind: kind.value, dateOrder: dateOrder?.value,
    columns: Object.fromEntries([...columns].map(([name, select]) => [name, select.value]).filter(([, value]) => value)) })
}

mapButton.addEventListener('click', async () => {
  reset()
  const request = requested
  const data = new FormData()
  for (const file of files.files) data.append('sourceFiles', file)
  const url = new URL(form.action)
  url.searchParams.set('name', 'import.provider.columns')
  mapButton.disabled = true
  status.textContent = 'Reading CSV column headings…'
  try {
    const response = await fetch(url, { method: 'POST', body: data })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Could not read the CSV columns.')
    if (request !== requested) return
    readMappings = result.reports.map(report => renderReport(report, result.profiles))
    preview.disabled = false
    status.textContent = 'Check the report types, column mappings and date order before previewing.'
    reports.querySelector('select')?.focus()
  } catch (error) {
    if (request === requested) status.textContent = error.message
  } finally {
    if (request === requested) mapButton.disabled = false
  }
})

form.addEventListener('submit', event => {
  if (!readMappings.length) {
    event.preventDefault()
    status.textContent = 'Map the CSV columns before previewing.'
    return
  }
  const mappings = readMappings.map(read => read())
  for (const { file, kind, columns } of mappings) {
    const values = Object.values(columns)
    const terms = ['Owner name', 'Owner email', 'Commission percent'].filter(name => Object.hasOwn(columns, name))
    const problem = new Set(values).size !== values.length ? 'Use a different source column for each mapped field.'
      : kind === 'reservations' && !columns['Listing ID'] && !columns['Listing name'] ? 'Map Listing ID or Listing name.'
        : kind === 'listings' && terms.length > 0 && terms.length < 3 ? 'Map all three owner terms or supply them in the Cabin cutover CSV.' : ''
    if (problem) {
      event.preventDefault()
      status.textContent = file + '. ' + problem
      return
    }
  }
  form.elements.mappings.value = JSON.stringify(mappings)
})
