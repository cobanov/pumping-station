import { readFile, writeFile } from 'node:fs/promises'
const read = (path) => readFile(path, 'utf8')
let html = await read('dist/index.html')
const js = html.match(/<script type="module" crossorigin src="(.*?)"><\/script>/)
const css = html.match(/<link rel="stylesheet" crossorigin href="(.*?)">/)
if (!js || !css) throw new Error('Missing Vite entry point')
let bundle = await read('dist' + js[1])
// Keep large binary assets out of the network JavaScript. Inline their
// exact bytes only when building a self-contained file for offline use.
const mime = { png: 'image/png', bin: 'application/octet-stream', hdr: 'application/octet-stream' }
const paths = new Set(
  [...bundle.matchAll(/\/assets\/[a-zA-Z0-9_.-]+\.(png|bin|hdr)\b/g)].map((m) => m[0]),
)
if (paths.size !== 10) throw new Error('Expected eight maps, the HDR sky and the light bake')
for (const path of paths) {
  const bytes = await readFile('dist' + path)
  bundle = bundle.replaceAll(
    path,
    'data:' + mime[path.split('.').pop()] + ';base64,' + bytes.toString('base64'),
  )
}
const style = await read('dist' + css[1])
const notices = await Promise.all(
  ['CREDITS.md', 'node_modules/three/LICENSE', 'node_modules/@dimforge/rapier3d-compat/LICENSE'].map(
    read,
  ),
)
html = html
  .replace(
    js[0],
    () => '<script type="module">' + bundle.replaceAll('</script', '<\\/script') + '</script>',
  )
  .replace(css[0], () => '<style>' + style + '</style>')
  .replace(
    '</body>',
    () =>
      '<pre hidden>' +
      notices.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</pre></body>',
  )
await writeFile('dist/Counterflow.html', html)
await writeFile(
  'dist/Counterflow-Canal.html',
  html.replace('<html lang="en">', '<html lang="en" data-room="02">'),
)
