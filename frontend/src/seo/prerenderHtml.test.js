import { describe, expect, it } from 'vitest'
import { buildHeadModel } from './headModel'
import { applyHeadModel, buildPrerenderedHtml, fileForUrl } from './prerenderHtml'

const TEMPLATE = `<!doctype html>
<html lang="th">
  <head>
    <meta name="description" content="old" />
    <meta property="og:title" content="old title" />
    <title>old title</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/assets/index.js"></script>
  </body>
</html>`

const model = buildHeadModel({
  siteUrl: 'https://example.th', siteName: 'Clinic', language: 'en', path: '/blog/scaling',
  title: 'Scaling & "more"', description: 'A <b> description', jsonLd: [{ '@type': 'BlogPosting', headline: '</script>' }],
})

describe('applyHeadModel', () => {
  const html = applyHeadModel(TEMPLATE, model)

  it('replaces the template tags in place instead of duplicating them', () => {
    expect(html.match(/name="description"/g)).toHaveLength(1)
    expect(html.match(/<title>/g)).toHaveLength(1)
    expect(html.match(/property="og:title"/g)).toHaveLength(1)
    expect(html).toContain('<title>Scaling &amp; "more"</title>')
    expect(html).toContain('<meta name="description" content="A &lt;b&gt; description" />')
  })

  it('adds canonical, hreflang and JSON-LD once, marked so the app can take them over', () => {
    expect(html.match(/rel="canonical"/g)).toHaveLength(1)
    expect(html).toContain('<link rel="canonical" href="https://example.th/en/blog/scaling" data-prerender />')
    expect(html.match(/rel="alternate" hreflang=/g)).toHaveLength(3)
    expect(html).toContain('hreflang="x-default" href="https://example.th/blog/scaling"')
    const script = html.match(/<script type="application\/ld\+json" data-prerender>(.*?)<\/script>/)[1]
    expect(script).not.toContain('</script>')
    expect(JSON.parse(script).headline).toBe('</script>')
  })
})

describe('buildPrerenderedHtml', () => {
  const page = buildPrerenderedHtml(TEMPLATE, { appHtml: '<h1>Hello</h1>', language: 'en', head: model, rootPath: '/en/blog/scaling', preloads: ['/assets/a.js'] })

  it('sets the language, the markup, the rendered path and the mismatch guard', () => {
    expect(page).toContain('<html lang="en">')
    expect(page).toContain('<div id="root" data-prerendered="/en/blog/scaling"><h1>Hello</h1></div>')
    expect(page).toContain("getAttribute('data-prerendered')")
    expect(page).toContain('<link rel="modulepreload" crossorigin href="/assets/a.js">')
  })

  it('refuses a template that was already prerendered', () => {
    expect(() => buildPrerenderedHtml(page, { appHtml: '', language: 'th', head: null, rootPath: '/' })).toThrow(/already prerendered/)
  })
})

describe('fileForUrl', () => {
  it('writes flat files so Apache does not redirect /about to /about/', () => {
    expect(fileForUrl('/')).toBe('index.html')
    expect(fileForUrl('/about')).toBe('about.html')
    expect(fileForUrl('/en')).toBe('en.html')
    expect(fileForUrl('/blog/scaling')).toBe('blog/scaling.html')
    expect(fileForUrl('/en/blog/scaling')).toBe('en/blog/scaling.html')
  })
})
