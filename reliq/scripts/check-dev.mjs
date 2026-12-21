import assert from 'node:assert/strict'

const origin = process.argv[2] ?? 'http://127.0.0.1:5173'
for (const path of ['/', '/src/styles.css', '/src/styles.css?direct', '/src/App.tsx', '/src/components/ui/button.tsx', '/src/components/ui/switch.tsx']) {
  const response = await fetch(new URL(path, origin))
  const body = await response.text()
  assert.equal(response.status, 200, `${path}: HTTP ${response.status}\n${body.slice(0, 1000)}`)
  assert.ok(!body.includes('class does not exist'), `${path}: Tailwind failed to resolve a utility`)
  if (path.includes('styles.css')) {
    assert.ok(body.includes('border-color: hsl(var(--border))'), `${path}: border token missing`)
    assert.ok(body.includes('.bg-primary'), `${path}: shadcn component styles missing`)
  }
  console.log(`OK ${origin}${path}`)
}
