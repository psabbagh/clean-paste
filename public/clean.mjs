// Character groups informed by Guillaume Meyer and contributors' watermarks-remover.
// See LICENSE.txt. Deliberately separate typographic choices from hidden payloads.
export const groups = {
  hidden: { label: 'Hidden characters', enabled: true },
  spaces: { label: 'Unusual spaces', enabled: true },
  format: { label: 'Language and emoji formatting', enabled: false },
}

const names = new Map([
  [0xad, 'Soft hyphen'],
  [0x34f, 'Combining grapheme joiner'],
  [0x61c, 'Arabic letter mark'],
  [0x200b, 'Zero-width space'],
  [0x200c, 'Zero-width non-joiner'],
  [0x200d, 'Zero-width joiner'],
  [0x200e, 'Left-to-right mark'],
  [0x200f, 'Right-to-left mark'],
  [0x2060, 'Word joiner'],
  [0xfeff, 'Byte order mark'],
  [0xa0, 'Nonbreaking space'],
  [0x2009, 'Thin space'],
  [0x202f, 'Narrow nonbreaking space'],
  [0x3000, 'Ideographic space'],
  [0x202d, 'Left-to-right override'],
  [0x202e, 'Right-to-left override'],
  [0x2063, 'Invisible separator'],
  [0x3164, 'Hangul filler'],
])

const special =
  /[\p{Default_Ignorable_Code_Point}\p{Zs}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u0084\u0086-\u009f\ufff9-\ufffb]/gu
const removable =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u200b\u2060\u206a-\u206f\ufeff\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]/u
// Only treat joiners as stray inside an ASCII word, where they have no joining role.
const stray =
  /(?<=[a-zA-Z0-9])[\u200b-\u200d\u2060\ufeff\ufe00-\ufe0f]+(?=[a-zA-Z0-9])/gu
const space = /\p{Zs}/u
const flag = /\u{1f3f4}[\u{e0030}-\u{e0039}\u{e0061}-\u{e007a}]{2,8}\u{e007f}/gu

function describe(n) {
  if (names.has(n)) return names.get(n)
  if (n >= 0xe0000 && n <= 0xe007f) return 'Unicode tag'
  if (n >= 0xe0100 || (n >= 0xfe00 && n <= 0xfe0f)) return 'Variation selector'
  if ((n >= 0x202a && n <= 0x202e) || (n >= 0x2061 && n <= 0x2069))
    return n >= 0x2061 && n <= 0x2064 ? 'Math operator' : 'Direction control'
  if (n < 0xa0) return 'Control character'
  return 'Formatting character'
}

export const defaults = Object.fromEntries(
  Object.entries(groups).map(([key, g]) => [key, g.enabled]),
)

export function inspect(text, settings = defaults) {
  const counts = new Map()
  const marks = []
  const chunks = []
  let start = 0,
    changes = 0,
    found = 0,
    flagEnd = 0
  const runs = text.matchAll(stray)
  let run = runs.next().value
  const flags = text.matchAll(flag)
  let next = flags.next().value
  for (const match of text.matchAll(special)) {
    const ch = match[0]
    if (ch === ' ') continue
    const index = match.index
    while (next && next.index <= index) {
      flagEnd = next.index + next[0].length
      next = flags.next().value
    }
    while (run && index >= run.index + run[0].length) run = runs.next().value
    const inWord = run && index >= run.index
    const n = ch.codePointAt(0)
    const ideographSelector =
      n >= 0xe0100 &&
      n <= 0xe01ef &&
      /\p{Unified_Ideograph}$/u.test(text.slice(Math.max(0, index - 2), index))
    // Keep ideographic spaces, joiners, direction marks and regional flag tags by default.
    const group =
      space.test(ch) && n !== 0x3000
        ? 'spaces'
        : inWord ||
            (index >= flagEnd && !ideographSelector && removable.test(ch))
          ? 'hidden'
          : 'format'
    const key = group + n
    if (!counts.has(key))
      counts.set(key, {
        code: 'U+' + n.toString(16).toUpperCase().padStart(4, '0'),
        name:
          names.get(n) || (group === 'spaces' ? 'Special space' : describe(n)),
        group,
        count: 0,
        changed: settings[group],
      })
    const item = counts.get(key)
    item.count++
    found++
    if (marks.length < 400) marks.push({ index, length: ch.length, item })
    if (item.changed) {
      changes++
      chunks.push(text.slice(start, index))
      if (group === 'spaces') chunks.push(' ')
      start = index + ch.length
    }
  }
  chunks.push(text.slice(start))
  return {
    clean: chunks.join(''),
    marks,
    changes,
    found,
    items: [...counts.values()],
  }
}
