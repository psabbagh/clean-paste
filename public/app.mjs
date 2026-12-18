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

function download(blob, name) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
el('save').onclick = () =>
  download(
    new Blob([el('output').textContent], { type: 'text/plain;charset=utf-8' }),
    filename,
  )

const subtitle = document.querySelector('.intro p')
const textSubtitle = subtitle.textContent
function mode(files) {
  subtitle.textContent = files
    ? 'Clear metadata from photos, Word documents and PDFs in your browser.'
    : textSubtitle
  el('filePanel').hidden = !files
  el('textPanel').hidden = files
  el('textMode').setAttribute('aria-pressed', String(!files))
  el('fileMode').setAttribute('aria-pressed', String(files))
  message()
}
el('textMode').onclick = () => mode(false)
el('fileMode').onclick = () => mode(true)

let worker, timeout
function stopWorker() {
  worker?.terminate()
  worker = null
  clearTimeout(timeout)
}
function clearResult() {
  stopWorker()
  message()
  el('fileResult').hidden = true
  el('dropArea').hidden = false
  el('downloadFile').hidden = true
  el('downloadFile').onclick = null
  for (const id of [
    'fileStatus',
    'fileKind',
    'fileName',
    'fileSize',
    'removed',
    'kept',
  ])
    el(id).replaceChildren()
}
el('resetFile').onclick = () => {
  clearResult()
  el('choose').focus()
}
function fileSize(bytes) {
  return bytes < 1024
    ? bytes + ' bytes'
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + ' KiB'
      : (bytes / 1048576).toFixed(1) + ' MiB'
}
function cleanFile(file, format, outputName) {
  mode(true)
  clearResult()
  el('dropArea').hidden = true
  el('fileResult').hidden = false
  el('fileName').textContent = file.name
  el('fileKind').textContent = format.toUpperCase()
  el('fileSize').textContent = fileSize(file.size)
  el('fileStatus').textContent = 'Checking metadata…'
  if (!file.size || file.size > 20 * 1048576) {
    el('fileStatus').textContent = 'Choose a nonempty file up to 20 MiB.'
    return
  }

  function problem(text) {
    stopWorker()
    el('fileStatus').textContent = 'Couldn’t clean this file'
    el('kept').textContent = text
  }
  try {
    const job = new Worker('./file-worker.mjs', { type: 'module' })
    worker = job
    timeout = setTimeout(
      () => problem('Processing took too long. Try a smaller file.'),
      30000,
    )
    job.onerror = () => {
      if (worker === job)
        problem('Please reload the page and try again in a current browser.')
    }
    job.onmessage = ({ data: { error, blob, removed } }) => {
      if (worker !== job) return
      if (error) return problem(error)
      stopWorker()
      el('fileSize').textContent =
        'Original ' + fileSize(file.size) + ' · Copy ' + fileSize(blob.size)
      el('fileStatus').textContent = removed.length
        ? 'Removed from your copy'
        : 'No supported metadata found'
      for (const label of removed) el('removed').append(node('li', label))
      const kept =
        format === 'docx'
          ? 'Text, comments, tracked changes and embedded media stay in the file.'
          : format === 'pdf'
            ? 'Page content, annotations and attachments stay in the file.'
            : 'Image pixels stay intact. Visible watermarks and marks embedded in pixels remain.'
      el('kept').textContent = kept
      const save = el('downloadFile')
      save.hidden = false
      save.querySelector('span').textContent = removed.length
        ? 'Download clean copy'
        : 'Download unchanged copy'
      save.onclick = () => download(blob, outputName)
    }
    job.postMessage({ file, format })
  } catch {
    problem(
      'This browser couldn’t start the file processor. Try an updated browser.',
    )
  }
}
async function load(files) {
  const when = ++revision
  if (!el('filePanel').hidden) clearResult()
  if (files.length !== 1) return message('Choose one file at a time.')
  const file = files[0]
  const outputName = file.name.replace(/(\.[^.]+)$/, '-clean$1')
  const ext = file.name.split('.').pop().toLowerCase()
  if (/\.(jpe?g|png|webp|docx|pdf)$/i.test(file.name))
    return cleanFile(file, ext === 'jpg' ? 'jpeg' : ext, outputName)
  if (!/\.(txt|md|markdown)$/i.test(file.name))
    return message(
      ext === 'doc'
        ? 'Save this Word document as .docx first.'
        : 'Choose a JPG, PNG, WebP, DOCX, PDF, TXT or Markdown file.',
    )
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
    mode(false)
    setText(text, outputName)
  } catch {
    if (when === revision)
      message('Couldn’t read that file. Save it as UTF-8 text and try again.')
  }
}
el('import').onclick =
  el('choose').onclick =
  el('another').onclick =
    () => el('file').click()
el('file').onchange = (event) => {
  if (event.target.files.length) load(event.target.files)
  event.target.value = ''
}
window.ondragover = (event) => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  const target = el('filePanel').hidden
    ? el('original')
    : document.querySelector('.file-card')
  target.classList.add('dragging')
}
window.ondragleave = (event) => {
  if (!event.relatedTarget)
    document.querySelector('.dragging')?.classList.remove('dragging')
}
window.ondrop = (event) => {
  document.querySelector('.dragging')?.classList.remove('dragging')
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
