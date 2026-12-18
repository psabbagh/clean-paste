import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cleanImage, crc32 } from '../public/images.mjs'
import { cleanWord, cleanPdf } from '../public/documents.mjs'
import fflate from '../public/vendor/fflate-0.8.4.js'
import pdfLib from '../public/vendor/pdf-lib-1.17.1.js'

const fixture = name => readFileSync(new URL('./fixtures/' + name, import.meta.url))
const encode = text => new TextEncoder().encode(text)
const { PDFDocument, PDFName } = pdfLib

// Synthetic photos with test GPS, artist and camera fields, rotated 90 degrees.
for (const [name, format, marker] of [
  ['photo.jpg', 'jpeg', [0xff, 0xda]],
  ['progressive.jpg', 'jpeg', [0xff, 0xda]],
  ['photo.png', 'png', 'IDAT'],
  ['photo.webp', 'webp', 'VP8 '],
]) {
  test(name + ' loses private fields and preserves compressed pixels', () => {
    const input = fixture(name)
    const { bytes, removed } = cleanImage(input, format)
    const output = Buffer.from(bytes)
    assert.deepEqual(input, fixture(name))
    assert.ok(removed.some(label => label.includes('except orientation')))
    assert.ok(input.includes('SamplePrivateAuthor'))
    assert.doesNotMatch(output.toString('latin1'), /SamplePrivate|Test Camera/)
    const offset = input.indexOf(Buffer.from(marker))
    assert.ok(offset > 0)
    const end = format === 'webp' ? input.indexOf('EXIF', offset) : input.length
    assert.ok(end > offset)
    assert.ok(output.includes(input.subarray(offset, end)))
    assert.deepEqual(cleanImage(bytes, format), { bytes, removed: [] })
  })
}

test('bad checksums, truncated files and extra JPEG payloads fail closed', () => {
  const png = fixture('photo.png')
  png[18] ^= 1
  assert.throws(() => cleanImage(png, 'png'))
  assert.throws(() => cleanImage(fixture('photo.webp').subarray(0, 64), 'webp'))
  assert.throws(() => cleanImage(Buffer.concat([fixture('photo.jpg'), encode('extra')]), 'jpeg'))
  assert.throws(() => cleanImage(png, 'jpeg'))
})

function word(extra = {}) {
  return fflate.zipSync({
    '[Content_Types].xml': encode('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': encode('<Relationships/>'),
    'word/document.xml': encode('<document>Visible content</document>'),
    'word/comments.xml': encode('<comments>Keep this comment</comments>'),
    'word/media/picture.png': new Uint8Array(fixture('photo.png')),
    'docProps/core.xml': encode('<coreProperties>Private author</coreProperties>'),
    'docProps/app.xml': encode('<Properties>Private company</Properties>'),
    'docProps/custom.xml': encode('<Properties>Private value</Properties>'),
    ...extra,
  })
}

test('Word cleanup only changes the three document property parts', async () => {
  const original = word()
  const { bytes, removed } = await cleanWord(original)
  assert.equal(removed.length, 3)
  const before = fflate.unzipSync(original)
  const after = fflate.unzipSync(bytes)
  assert.deepEqual(Object.keys(after), Object.keys(before))
  for (const [name, data] of Object.entries(after)) {
    if (name.startsWith('docProps/')) {
      assert.doesNotMatch(new TextDecoder().decode(data), /Private/)
    } else assert.deepEqual(data, before[name])
  }
  assert.deepEqual(await cleanWord(bytes), { bytes, removed: [] })
})

test('Word rejects unrelated archives, signatures, macros and oversized parts', async () => {
  await assert.rejects(cleanWord(fflate.zipSync({ 'other.txt': encode('test') })))
  for (const part of ['_xmlsignatures/sig1.xml', 'word/vbaProject.bin']) {
    await assert.rejects(cleanWord(word({ [part]: encode('test') })), /Signed/)
  }
  const zip = word()
  const directory = Buffer.from(zip).indexOf('PK\x01\x02')
  new DataView(zip.buffer).setUint32(directory + 24, 65 * 1024 * 1024, true)
  await assert.rejects(cleanWord(zip), /64 MiB/)
})

test('PDF cleanup removes document and page metadata including orphaned bytes', async () => {
  const doc = await PDFDocument.create({ updateMetadata: false })
  const first = doc.addPage([420, 300])
  doc.addPage([300, 420])
  doc.setAuthor('Private author')
  doc.context.trailerInfo.ID = doc.context.obj([pdfLib.PDFHexString.of('abcd'), pdfLib.PDFHexString.of('abcd')])
  const tag = PDFName.of('Metadata')
  for (const obj of [doc.catalog, first.node]) {
    const stream = doc.context.stream('<xml>Private XMP</xml>', { Type: 'Metadata', Subtype: 'XML' })
    obj.set(tag, doc.context.register(stream))
  }
  for (const useObjectStreams of [false, true]) {
    const input = await doc.save({ useObjectStreams })
    const { bytes, removed } = await cleanPdf(input)
    const result = await PDFDocument.load(bytes, { updateMetadata: false })
    assert.equal(removed.length, 3)
    assert.equal(result.context.trailerInfo.Info, undefined)
    assert.equal(result.context.trailerInfo.ID, undefined)
    assert.equal(result.catalog.has(tag), false)
    assert.equal(result.getPage(0).node.has(tag), false)
    assert.deepEqual(result.getPages().map(p => p.getSize()), doc.getPages().map(p => p.getSize()))
    assert.ok(!Buffer.from(bytes).includes('Private XMP'))
    assert.deepEqual(await cleanPdf(bytes), { bytes, removed: [] })
  }
})

test('PDF rejects signature markers and truncated input', async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  doc.catalog.set(PDFName.of('Perms'), doc.context.obj({ DocMDP: { Type: 'Sig' } }))
  await assert.rejects(cleanPdf(await doc.save()), /signed/)
  await assert.rejects(cleanPdf(encode('%PDF-1.7')))
})

test('image copies omit embedded Content Credentials and keep unrelated JPEG segments', () => {
  const manifest = Buffer.from('6332706100110010800000aa00389b71036332706100', 'hex')
  function fragment(id, seq, data) {
    const header = Buffer.from('ffeb00004a500000000000000000002a6a756d62', 'hex')
    header.writeUInt16BE(header.length + data.length - 2, 2)
    header.writeUInt16BE(id, 6)
    header.writeUInt32BE(seq, 8)
    return Buffer.concat([header, data])
  }
  const first = fragment(1, 1, Buffer.concat([Buffer.from('0000001e6a756d64', 'hex'), manifest]))
  const second = fragment(1, 2, Buffer.from('part'))
  const other = fragment(2, 1, Buffer.from('keep me'))
  const jpg = fixture('photo.jpg')
  const jpeg = Buffer.concat([jpg.subarray(0, 2), first, second, other, jpg.subarray(2)])
  const png = fixture('photo.png')
  const chunk = Buffer.concat([Buffer.alloc(4), Buffer.from('caBX'), manifest, Buffer.alloc(4)])
  chunk.writeUInt32BE(manifest.length)
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4)
  const webp = Buffer.concat([fixture('photo.webp'), Buffer.from('C2PA'), Buffer.alloc(4), manifest])
  webp.writeUInt32LE(webp.length - 8, 4)
  webp.writeUInt32LE(manifest.length, webp.length - manifest.length - 4)
  for (const [format, input] of [
    ['jpeg', jpeg],
    ['png', Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)])],
    ['webp', webp],
  ]) {
    const { bytes, removed } = cleanImage(input, format)
    assert.ok(removed.some(label => label.includes('C2PA')))
    const out = Buffer.from(bytes)
    assert.ok(!out.includes(manifest))
    if (format === 'jpeg') {
      assert.ok(!out.includes(second))
      assert.ok(out.includes(other))
    }
    assert.deepEqual(cleanImage(bytes, format).removed, [])
  }
})
