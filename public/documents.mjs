import { crc32 } from './images.mjs'

export class FileProblem extends Error {}
const decode = (data) => new TextDecoder().decode(data)
const encode = (text) => new TextEncoder().encode(text)
function requireValid(ok) {
  if (!ok) throw new Error('Invalid document structure')
}

const properties = [
  [
    'core',
    'Core properties (author, title and dates)',
    'coreProperties',
    'http://schemas.openxmlformats.org/package/2006/metadata/core-properties',
  ],
  [
    'app',
    'Application properties (company and software)',
    'Properties',
    'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties',
  ],
  [
    'custom',
    'Custom document properties',
    'Properties',
    'http://schemas.openxmlformats.org/officeDocument/2006/custom-properties',
  ],
]

// The ZIP reader handles decompression. Bound its work before allocating, reject
// overlapping names and verify each part's checksum before repacking anything.
function zipDirectory(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (i) => d.getUint16(i, true),
    u32 = (i) => d.getUint32(i, true)
  requireValid(u32(0) === 0x04034b50)
  let footer = bytes.length - 22
  while (
    footer > 0 &&
    footer >= bytes.length - 65557 &&
    u32(footer) !== 0x06054b50
  )
    footer--
  requireValid(
    footer > 0 &&
      u32(footer) === 0x06054b50 &&
      footer + 22 + u16(footer + 20) === bytes.length,
  )
  const count = u16(footer + 10)
  requireValid(count === u16(footer + 8) && count > 0 && count <= 4096)
  let i = u32(footer + 16),
    total = 0
  const directory = new Map()
  for (let index = 0; index < count; index++) {
    requireValid(u32(i) === 0x02014b50 && !(u16(i + 8) & 1))
    const length = u16(i + 28)
    const name = decode(bytes.subarray(i + 46, i + 46 + length)).toLowerCase()
    requireValid(
      !directory.has(name) &&
        !name.startsWith('/') &&
        !name.includes('..') &&
        !name.includes('\\') &&
        !name.includes('\0'),
    )
    if (name.startsWith('_xmlsignatures/') || name.endsWith('vbaproject.bin'))
      throw new FileProblem(
        'Signed and macro-enabled Word files aren’t supported. Use an unsigned .docx copy.',
      )
    const size = u32(i + 24)
    total += size
    if (total > 64 * 1024 * 1024)
      throw new FileProblem(
        'This Word file expands beyond 64 MiB. Try a smaller document.',
      )
    directory.set(name, { size, crc: u32(i + 16) })
    i += 46 + length + u16(i + 30) + u16(i + 32)
  }
  requireValid(i === footer)
  return directory
}

export async function cleanWord(bytes) {
  const directory = zipDirectory(bytes)
  const lib = await import('./vendor/fflate-0.8.4.js')
  const { zipSync, unzipSync } = lib.default ?? globalThis.fflate
  const files = unzipSync(bytes, {
    filter: (entry) => {
      const expected = directory.get(entry.name.toLowerCase())
      requireValid(
        expected &&
          expected.size === entry.originalSize &&
          (entry.compression !== 0 || entry.size === expected.size),
      )
      return true
    },
  })
  const paths = Object.keys(files)
  requireValid(paths.length === directory.size)
  for (const path of paths) {
    const entry = directory.get(path.toLowerCase())
    requireValid(
      files[path].length === entry.size && crc32(files[path]) === entry.crc,
    )
  }
  requireValid(
    files['_rels/.rels'] &&
      files['word/document.xml']?.length &&
      /wordprocessingml\.document\.main\+xml/i.test(
        decode(files['[Content_Types].xml']),
      ),
  )
  const removed = []
  // Empty only these property parts, keeping their package relationships intact.
  for (const [id, label, root, namespace] of properties) {
    const path = paths.find(
      (name) => name.toLowerCase() === 'docprops/' + id + '.xml',
    )
    if (!path) continue
    const blank = '<' + root + ' xmlns="' + namespace + '"/>'
    if (decode(files[path]) === blank) continue
    files[path] = encode(blank)
    removed.push(label)
  }
  if (!removed.length) return { bytes, removed }
  const out = zipSync(files, { level: 4, mtime: new Date(1980, 0, 1) })
  zipDirectory(out)
  return { bytes: out, removed }
}

export async function cleanPdf(bytes) {
  requireValid(
    decode(bytes.subarray(0, 5)) === '%PDF-' &&
      decode(bytes.subarray(-1024)).includes('%%EOF'),
  )
  const lib = await import('./vendor/pdf-lib-1.17.1.js')
  const { PDFDocument, PDFName, PDFRef, PDFArray, PDFDict, PDFStream } =
    lib.default ?? globalThis.PDFLib
  const name = (key) => PDFName.of(key)
  const options = { updateMetadata: false, throwOnInvalidObject: true }
  let pdf
  try {
    pdf = await PDFDocument.load(bytes, options)
  } catch (error) {
    if (/encrypt/i.test(error.message))
      throw new FileProblem(
        'Encrypted PDFs can’t be cleaned. Choose an unlocked copy.',
      )
    throw error
  }
  const ctx = pdf.context
  const pages = pdf.getPageCount()
  requireValid(pages > 0)
  const removed = new Set()
  if (ctx.trailerInfo.Info) {
    delete ctx.trailerInfo.Info
    removed.add('PDF properties (author, title, software and dates)')
  }
  if (ctx.trailerInfo.ID) {
    delete ctx.trailerInfo.ID
    removed.add('PDF file identifier')
  }

  // Rebuild from the catalog, excluding metadata streams and their descendants.
  // Deleting only the links would let the writer include their bytes as orphans.
  const reachable = new Set()
  const pending = [ctx.trailerInfo.Root]
  while (pending.length) {
    const obj = pending.pop()
    if (obj instanceof PDFRef) {
      if (reachable.has(obj)) continue
      reachable.add(obj)
      pending.push(ctx.lookup(obj))
    } else if (obj instanceof PDFArray) {
      for (let i = 0; i < obj.size(); i++) pending.push(obj.get(i))
    } else {
      const dict = obj instanceof PDFStream ? obj.dict : obj
      if (!(dict instanceof PDFDict)) continue
      if (
        dict.lookup(name('Type')) === name('Sig') ||
        dict.has(name('ByteRange')) ||
        dict.has(name('DocMDP'))
      )
        throw new FileProblem(
          'This PDF appears to be signed. Use an unsigned copy to preserve the original signature.',
        )
      if (dict.has(name('Metadata'))) {
        dict.delete(name('Metadata'))
        removed.add('XMP metadata')
      }
      for (const [, value] of dict.entries()) pending.push(value)
    }
  }
  if (!removed.size) return { bytes, removed: [] }
  for (const [ref] of ctx.enumerateIndirectObjects())
    if (!reachable.has(ref)) ctx.delete(ref)
  const out = await pdf.save({
    updateFieldAppearances: false,
    addDefaultPage: false,
  })
  const check = await PDFDocument.load(out, options)
  requireValid(
    !check.context.trailerInfo.Info &&
      !check.context.trailerInfo.ID &&
      !check.catalog.has(name('Metadata')) &&
      check.getPageCount() === pages,
  )
  return { bytes: out, removed: [...removed] }
}
