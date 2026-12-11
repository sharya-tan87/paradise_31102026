import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { splitLocale } from '../src/locales/namespaces.js'

const PREFIX = 'virtual:locale/'
const RESOLVED = '\0virtual:locale/'

/**
 * Virtual modules `virtual:locale/<lang>/<part>` (part = public | dashboard): one part of src/locales/<lang>.json.
 * Each becomes its own lazy chunk, so only the active language's public strings are downloaded up front.
 * The JSON files stay the single source (tests and the sitemap/llms.txt builders read them whole).
 */
export default function localeSplitPlugin() {
  return {
    name: 'paradise-locale-split',
    resolveId(id) {
      return id.startsWith(PREFIX) ? `\0${id}` : null
    },
    load(id) {
      if (!id.startsWith(RESOLVED)) return null
      const [language, part] = id.slice(RESOLVED.length).split('/')
      const file = fileURLToPath(new URL(`../src/locales/${language}.json`, import.meta.url))
      this.addWatchFile(file)
      const split = splitLocale(JSON.parse(readFileSync(file, 'utf8')))
      if (!split[part]) throw new Error(`Unknown locale part "${part}"`)
      return `export default ${JSON.stringify(split[part])}`
    }
  }
}
