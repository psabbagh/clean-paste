import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspect, defaults } from '../public/clean.mjs'

test('ordinary text is unchanged, including Markdown line endings', () => {
  for (const text of [
    '',
    '  Hello…  \r\n\t“ok” —\n',
    'Crème, 東京. e\u0301',
    'العربية',
    '<b>3</b>',
  ]) {
    const r = inspect(text)
    assert.equal(r.clean, text)
    assert.equal(r.found, 0)
  }
})
test('removes invisible content with accurate counts and code point offsets', () => {
  const r = inspect('\ufeffa\u200b\u200bb\u00ad👋\u{e0041}\u{e0101}\u2060')
  assert.equal(r.clean, 'ab👋')
  assert.equal(r.changes, 7)
  assert.equal(r.items[1].count, 2)
  assert.equal(r.marks[4].index, 8)
  assert.equal(r.marks[5].index, 10)
  assert.equal(r.marks[5].length, 2)
})
test('keeps meaningful script controls and family emoji by default', () => {
  const text = 'می\u200cروم 👩‍👩‍👧‍👦 🏳️‍🌈 ❤️ \u2067שלום\u2069 क्‍ष　'
  const r = inspect(text)
  assert.equal(r.clean, text)
  assert.ok(r.found > 5)
  assert.equal(r.changes, 0)
  assert.equal(inspect(text, { ...defaults, format: true }).found, r.found)
  assert.equal(
    inspect('a\u202e\u200d\u200cb', { ...defaults, format: true }).clean,
    'ab',
  )
})
test('retains flag tags and removes a separate tag payload', () => {
  const scotland = '🏴\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}'
  assert.equal(
    inspect(scotland + '\u{e0041}' + scotland).clean,
    scotland + scotland,
  )
})
test('space replacement and removal work independently', () => {
  const text = 'x\u200b\u202f\u00a0\u2009y'
  assert.equal(inspect(text).clean, 'x   y')
  assert.equal(
    inspect(text, { ...defaults, spaces: false }).clean,
    text.replace('\u200b', ''),
  )
  assert.equal(
    inspect(text, { ...defaults, hidden: false }).clean,
    'x\u200b   y',
  )
})
test('limits highlights without truncating the copy or count', () => {
  const r = inspect('z\u200b'.repeat(50000))
  assert.equal(r.marks.length, 400)
  assert.equal(r.clean, 'z'.repeat(50000))
  assert.equal(r.changes, 50000)
  assert.equal(inspect(r.clean).changes, 0)
})
test('removes stray joiners inside ASCII words but keeps ideographic variants', () => {
  assert.equal(inspect('h\u200ce\u200d\u200b\u200cll\ufe00o').clean, 'hello')
  const text = '葛\u{e0100} 👩‍💻'
  assert.equal(inspect(text).clean, text)
})
