import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import config from '../postcss.config.js'

const stylesheet = fileURLToPath(new URL('../src/styles.css', import.meta.url))
const css = await readFile(stylesheet, 'utf8')

// Reproduce a runner launched from the parent workspace, not the app folder.
process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const result = await postcss([
  tailwindcss(config.plugins.tailwindcss),
  autoprefixer(config.plugins.autoprefixer),
]).process(css, { from: stylesheet })

// A Vite process may still hold its old, empty PostCSS options after HMR.
// The stylesheet must resolve its own config even in that case.
const automatic = await postcss([tailwindcss({})]).process(css, { from: stylesheet })
assert.ok(automatic.css.includes('border-color: hsl(var(--border))'), 'CSS @config must work with cached PostCSS options')

assert.ok(result.css.includes('border-color: hsl(var(--border))'), 'shadcn border token must compile')
assert.ok(result.css.includes('.bg-primary'), 'primary utility must be generated')
assert.ok(result.css.includes('.text-primary-foreground'), 'foreground utility must be generated')
assert.ok(result.css.includes('.bg-card'), 'card utility must be generated from app components')
console.log('Styles OK: explicit and cached/default PostCSS options compile shadcn tokens from the parent workspace.')
