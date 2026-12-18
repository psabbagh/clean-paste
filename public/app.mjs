import { inspect, groups } from './clean.mjs'

const el = (id) => document.getElementById(id)
const input = el('input')
const sample =
  'I copied this line from a draft.\n\nCan you spot the four in\u200bvisible charac\u00adters hiding\u00a0in this sen\u2060tence?'
let original = ''
let filename = 'clean.txt'
let revision = 0
let copyTimer

function message(text = '') {
  el('error').textContent = text
  el('error').hidden = !text
}

function showMarks(active) {
  input.hidden = active
  el('marked').hidden = !active
  el('view').textContent = active ? 'Edit text' : 'Show marks'
}

function node(tag, text, className = '') {
  const child = document.createElement(tag)
  child.textContent = text
  child.className = className
  return child
}

function count(text) {
  let n = 0
  for (const _ of text) n++
  return n.toLocaleString() + (n === 1 ? ' character' : ' characters')
}

function copyLabel(copied) {
  el('copyBtn').querySelector('span').textContent = copied
    ? 'Copied'
    : 'Copy text'
  el('copyBtn')
    .querySelector('use')
    .setAttribute('href', copied ? '#check' : '#copy')
}

function render(highlight) {
  revision++
  message()
  copyLabel(false)
  const settings = Object.fromEntries(
    Object.keys(groups).map((k) => [k, el(k).checked]),
  )
  const { clean, changes, found, marks, items } = inspect(original, settings)
  el('output').textContent = clean
  el('output').scrollTop = 0
  el('hint').hidden = !!original
  el('status').textContent = !original
    ? ''
    : !found
      ? 'No marks found'
      : !changes
        ? 'No changes'
        : changes + (changes === 1 ? ' change' : ' changes')
  el('copyBtn').disabled = el('save').disabled = !clean
  el('length').textContent = count(original)
  el('outlength').textContent = count(clean)
  el('sample').hidden = el('pasteBtn').hidden = !!original
  el('clear').hidden = !original
  el('view').hidden = el('report').hidden = !found
  el('limit').hidden = found <= marks.length
  el('summary').textContent =
    found + (found === 1 ? ' character found' : ' characters found')
  const fragment = document.createDocumentFragment()
  let offset = 0
  for (const { index, length, item } of marks) {
    const badge = node('mark', item.code, item.changed ? '' : 'kept')
    badge.title = item.name
    fragment.append(original.slice(offset, index), badge)
    offset = index + length
  }
  if (found) fragment.append(original.slice(offset))
  el('marked').replaceChildren(fragment)
  showMarks(Boolean(highlight && found))
  const rows = items.map((item) => {
    const row = node('div', '', 'row')
    const action = !item.changed
      ? 'Kept'
      : item.group === 'spaces'
        ? 'Replaced'
        : 'Removed'
    row.append(
      node('code', item.code, item.changed ? '' : 'kept'),
      node('span', item.name),
      node('span', action + ' × ' + item.count),
    )
    return row
  })
  el('rows').replaceChildren(...rows)
  if (original && !clean)
    message(
      'All characters were removed. Adjust cleanup settings to keep some of them.',
    )
}

function setText(text, name = 'clean.txt') {
  original = text
  filename = name
  input.value = text
  el('marked').scrollTop = 0
  render(true)
}

input.oninput = () => {
  original = input.value
  render(false)
}
input.onpaste = (event) => {
  if (!original && event.clipboardData?.getData('text/plain')) {
    event.preventDefault()
    setText(event.clipboardData.getData('text/plain'))
  }
}
el('sample').onclick = () => setText(sample)
el('clear').onclick = () => {
  setText('')
  input.focus()
}
el('view').onclick = () => {
  showMarks(!input.hidden)
  if (!input.hidden) input.focus()
}
el('pasteBtn').onclick = async () => {
  const when = revision
  try {
    const text = await navigator.clipboard.readText()
    if (revision !== when) return
    if (!text) return message('Your clipboard has no text.')
    setText(text)
  } catch {
    if (revision !== when) return
    input.focus()
    message('Paste directly in the editor using ⌘V, Ctrl+V or a long press.')
  }
}
el('copyBtn').onclick = async () => {
  const when = revision
  const output = el('output')
  try {
    await navigator.clipboard.writeText(output.textContent)
    if (revision !== when) return
    message()
    copyLabel(true)
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => copyLabel(false), 1800)
  } catch {
    if (revision !== when) return
    window.getSelection().selectAllChildren(output)
    message('Text selected. Use ⌘C, Ctrl+C or your device’s Copy command.')
  }
}
el('save').onclick = () => {
  const a = document.createElement('a')
  a.download = filename
  a.href = URL.createObjectURL(
    new Blob([el('output').textContent], { type: 'text/plain;charset=utf-8' }),
  )
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
async function load(files) {
  const when = ++revision
  if (files.length !== 1) return message('Choose a single text file.')
  const file = files[0]
  if (!/\.(txt|md|markdown)$/i.test(file.name))
    return message('Choose a .txt, .md or .markdown file.')
  if (!file.size || file.size > 1048576)
    return message('Choose a nonempty file up to 1 MiB.')
  try {
    const text = new TextDecoder('utf-8', {
      fatal: true,
      ignoreBOM: true,
    }).decode(await file.arrayBuffer())
    if (when !== revision) return
    if (text.includes('\0'))
      return message('This looks like a binary file. Choose UTF-8 plain text.')
    if (original && !confirm('Replace the current text with this file?')) return
    setText(text, file.name.replace(/(\.[^.]+)$/, '-clean$1'))
  } catch {
    if (when === revision)
      message('Couldn’t read that file. Save it as UTF-8 text and try again.')
  }
}
el('import').onclick = () => el('file').click()
el('file').onchange = (event) => {
  if (event.target.files.length) load(event.target.files)
  event.target.value = ''
}
window.ondragover = (event) => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  el('original').classList.add('dragging')
}
window.ondragleave = (event) => {
  if (!event.relatedTarget) el('original').classList.remove('dragging')
}
window.ondrop = (event) => {
  el('original').classList.remove('dragging')
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  load(event.dataTransfer.files)
}
el('settings').onclick = () => {
  const options = el('options')
  options.hidden = !options.hidden
  el('settings').setAttribute('aria-expanded', String(!options.hidden))
  if (!options.hidden) options.scrollIntoView({ block: 'nearest' })
}
el('options').onchange = () => render(input.hidden)
setText('')
