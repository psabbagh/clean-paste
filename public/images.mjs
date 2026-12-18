const view = (bytes) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const ascii = (bytes, i, n) => String.fromCharCode(...bytes.subarray(i, i + n))
function check(ok) {
  if (!ok) throw new Error('Invalid or unsupported image')
}
function join(parts) {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let pos = 0
  for (const part of parts) {
    out.set(part, pos)
    pos += part.length
  }
  return out
}

// Keep only the orientation entry from the first TIFF directory. Simply dropping
// the whole block turns some portrait photos sideways.
function orientationOnly(data) {
  const hasPrefix = ascii(data, 0, 6) === 'Exif\0\0'
  const tiff = hasPrefix ? data.subarray(6) : data
  const dir = view(tiff)
  const little = ascii(tiff, 0, 2) === 'II'
  if (!little && ascii(tiff, 0, 2) !== 'MM') return null
  if (dir.getUint16(2, little) !== 42) return null
  const start = dir.getUint32(4, little)
  const entries = dir.getUint16(start, little)
  for (let n = 0; n < entries; n++) {
    const i = start + 2 + n * 12
    if (dir.getUint16(i, little) !== 0x112) continue
    const value = dir.getUint16(i + 8, little)
    if (value < 2 || value > 8) return null
    const clean = Uint8Array.of(
      73,
      73,
      42,
      0,
      8,
      0,
      0,
      0,
      1,
      0,
      18,
      1,
      3,
      0,
      1,
      0,
      0,
      0,
      value,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    )
    return hasPrefix ? join([data.subarray(0, 6), clean]) : clean
  }
  return null
}

function scrubExif(bytes, removed) {
  const clean = orientationOnly(bytes)
  if (
    !clean ||
    bytes.length !== clean.length ||
    !bytes.every((b, i) => b === clean[i])
  ) {
    removed.add(clean ? 'EXIF details except orientation' : 'EXIF details')
  }
  return clean
}

const credentials = 'Embedded Content Credentials (C2PA)'

// APP11 also carries unrelated data. Match the manifest store UUID in its
// JUMBF description, then follow only consecutive fragments of that instance.
function credentialFragment(body, last) {
  if (body.length < 16 || ascii(body, 0, 2) !== 'JP' || ascii(body, 12, 4) !== 'jumb')
    return null
  const d = view(body)
  const id = d.getUint16(2)
  const sequence = d.getUint32(4)
  if (sequence !== 1)
    return last?.id === id && sequence === last.sequence + 1 ? { id, sequence } : null
  const description = d.getUint32(8) === 1 ? 24 : 16
  if (ascii(body, description + 4, 4) !== 'jumd') return null
  const offset = description + (d.getUint32(description) === 1 ? 16 : 8)
  return ascii(body, offset, 16) === 'c2pa\x00\x11\x00\x10\x80\x00\x00\xaa\x00\x38\x9b\x71'
    ? { id, sequence }
    : null
}

function jpeg(b, removed) {
  let fragment = null
  const d = view(b)
  check(d.getUint16(0) === 0xffd8)
  let start = 0,
    i = 2,
    scan = false,
    scans = 0
  const parts = []
  // Scan past entropy-coded data too, since progressive images have multiple scans.
  while (i < b.length) {
    if (scan) i = b.indexOf(255, i)
    check(i >= 0 && b[i] === 255)
    const marker = i
    while (b[i] === 255) i++
    const code = b[i++]
    if (scan && (code === 0 || (code >= 0xd0 && code <= 0xd7))) continue
    scan = false
    if (code === 0xd9) {
      check(scans > 0)
      // Do not silently truncate multi-picture or motion photographs.
      check(!b.subarray(i).some((x) => x !== 0 && x !== 255))
      parts.push(b.subarray(start, i))
      return join(parts)
    }
    const end = i + d.getUint16(i)
    check(end >= i + 2 && end <= b.length)
    const body = b.subarray(i + 2, end)
    let replacement
    fragment = code === 0xeb ? credentialFragment(body, fragment) : null
    if (fragment) {
      removed.add(credentials)
      replacement = null
    } else if (code === 0xda) {
      scans++
      scan = true
    } else if (code === 0xe1 && ascii(body, 0, 6) === 'Exif\0\0') {
      replacement = scrubExif(body, removed)
    } else if (
      code === 0xe1 ||
      code === 0xed ||
      code === 0xfe ||
      (code === 0xe0 && ascii(body, 0, 5) === 'JFXX\0')
    ) {
      removed.add(
        {
          225: 'XMP / application data',
          237: 'IPTC / Photoshop details',
          254: 'Image comments',
          224: 'Embedded thumbnail',
        }[code],
      )
      replacement = null
    } else if (
      code === 0xe0 &&
      ascii(body, 0, 5) === 'JFIF\0' &&
      body.length > 14
    ) {
      replacement = Uint8Array.from(body.subarray(0, 14))
      replacement.fill(0, 12)
      removed.add('Embedded thumbnail')
    }
    if (replacement !== undefined) {
      parts.push(b.subarray(start, marker))
      if (replacement)
        parts.push(
          Uint8Array.of(
            255,
            code,
            (replacement.length + 2) >> 8,
            (replacement.length + 2) & 255,
          ),
          replacement,
        )
      start = end
    }
    i = end
  }
  check(false)
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})
export function crc32(data) {
  let n = -1
  for (const byte of data) n = crcTable[(n ^ byte) & 255] ^ (n >>> 8)
  return (n ^ -1) >>> 0
}
function png(b, removed) {
  const d = view(b)
  check(ascii(b, 0, 8) === '\x89PNG\r\n\x1a\n' && ascii(b, 12, 4) === 'IHDR')
  const parts = [b.subarray(0, 8)]
  let pixels = false
  for (let i = 8; i < b.length; ) {
    const n = d.getUint32(i)
    const tag = ascii(b, i + 4, 4)
    const end = i + n + 12
    check(
      end <= b.length &&
        d.getUint32(end - 4) === crc32(b.subarray(i + 4, end - 4)),
    )
    if (tag === 'IDAT') pixels = true
    if (tag === 'caBX') removed.add(credentials)
    else if (tag === 'eXIf') {
      const clean = scrubExif(b.subarray(i + 8, end - 4), removed)
      if (clean) {
        const chunk = join([b.subarray(i, i + 8), clean, new Uint8Array(4)])
        view(chunk).setUint32(0, clean.length)
        view(chunk).setUint32(chunk.length - 4, crc32(chunk.subarray(4, -4)))
        parts.push(chunk)
      }
    } else if (['tEXt', 'zTXt', 'iTXt', 'tIME'].includes(tag)) {
      removed.add(
        tag === 'tIME' ? 'Modification time' : 'Text entries and comments',
      )
    } else parts.push(b.subarray(i, end))
    if (tag === 'IEND') {
      check(n === 0 && end === b.length && pixels)
      return join(parts)
    }
    i = end
  }
  check(false)
}

function webp(b, removed) {
  const d = view(b)
  check(
    ascii(b, 0, 4) === 'RIFF' &&
      ascii(b, 8, 4) === 'WEBP' &&
      d.getUint32(4, true) + 8 === b.length,
  )
  const parts = [b.slice(0, 12)]
  let header,
    exif = false,
    pixels = false
  for (let i = 12; i < b.length; ) {
    const n = d.getUint32(i + 4, true)
    const tag = ascii(b, i, 4)
    const end = i + 8 + n + (n % 2)
    check(end <= b.length)
    if (tag === 'VP8X') {
      check(n === 10 && !header)
      header = Uint8Array.from(b.subarray(i, end))
      parts.push(header)
    } else if (tag === 'EXIF') {
      const clean = scrubExif(b.subarray(i + 8, i + 8 + n), removed)
      if (clean) {
        exif = true
        const chunk = join([b.subarray(i, i + 8), clean])
        view(chunk).setUint32(4, clean.length, true)
        parts.push(chunk)
      }
    } else if (tag === 'XMP ') removed.add('XMP details')
    else if (tag === 'C2PA') removed.add(credentials)
    else {
      if (['VP8 ', 'VP8L', 'ANMF'].includes(tag)) pixels = true
      parts.push(b.subarray(i, end))
    }
    i = end
  }
  check(pixels)
  if (header) header[8] = (header[8] & ~12) | (exif ? 8 : 0)
  const out = join(parts)
  view(out).setUint32(4, out.length - 8, true)
  return out
}

export function cleanImage(bytes, format) {
  const removed = new Set()
  const result = { jpeg, png, webp }[format](bytes, removed)
  return { bytes: removed.size ? result : bytes, removed: [...removed] }
}
