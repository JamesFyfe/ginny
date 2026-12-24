import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

/** The music player (music-player/): built apart from the game, as one HTML file that opens on its own. */

const pianoDir = new URL('./public/piano/', import.meta.url)

/** `virtual:piano`: the game's piano recordings as base64, by file name without the extension. */
function piano(): Plugin {
  const id = '\0virtual:piano'
  return {
    name: 'piano',
    resolveId: (source) => (source === 'virtual:piano' ? id : null),
    load(source) {
      if (source !== id) return null
      const files = readdirSync(pianoDir).filter((file) => file.endsWith('.m4a'))
      const notes = files.map((file) => [file.slice(0, -4), readFileSync(new URL(file, pianoDir), 'base64')])
      return `export default ${JSON.stringify(Object.fromEntries(notes))}`
    },
  }
}

/** Puts the built script inside the page, so the file also works from disk. */
function oneFile(): Plugin {
  return {
    name: 'one-file',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') throw new Error('No page in the build')
      let html = String(page.source)
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type !== 'chunk') continue
        const code = file.code.replaceAll('</script', '<\\/script')
        html = html.replace(/<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/, () => `<script type="module">${code}</script>`)
        delete bundle[name]
      }
      page.source = html
    },
  }
}

export default defineConfig({
  root: 'music-player',
  base: './',
  publicDir: false,
  plugins: [piano(), oneFile()],
  build: { outDir: 'dist', emptyOutDir: true, modulePreload: false },
})
