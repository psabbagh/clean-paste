import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = file => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8')
const html = read('index.html')
const url = 'https://clean.pierresabbagh.com/'

test('the search title describes the tool while its name stays Clean Paste', () => {
  const title = html.match(/<title>([^<]+)<\/title>/)[1]
  assert.equal(title, 'Free AI Text Watermark Remover – Clean Paste')
  assert.ok(html.includes('property="og:title" content="' + title + '"'))
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1])
  assert.equal(data.name, 'Clean Paste')
  assert.equal(data.url, url)
  assert.equal(data.author.name, 'Pierre Sabbagh')
  assert.ok(html.includes('word choice'))
})

test('the sitemap, crawler rules, share image and canonical URL agree', () => {
  assert.ok(html.includes('rel="canonical" href="' + url + '"'))
  assert.ok(html.includes('property="og:url" content="' + url + '"'))
  assert.ok(html.includes('property="og:image" content="' + url + 'example.png"'))
  assert.ok(read('robots.txt').includes('Sitemap: ' + url + 'sitemap.xml'))
  assert.ok(read('sitemap.xml').includes('<loc>' + url + '</loc>'))
  assert.doesNotMatch(html + read('_headers'), /noindex/i)
  assert.ok(readFileSync(new URL('../public/example.png', import.meta.url)).length > 0)
})

test('the hosting layer cannot add an analytics script or send draft content', () => {
  const headers = read('_headers')
  assert.match(headers, /Cache-Control: public, no-transform/)
  assert.match(headers, /script-src 'self'/)
  assert.match(headers, /connect-src 'none'/)
})
