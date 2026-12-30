import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { zipSync } from 'fflate'

const sampleRoot = new URL('../../samples/', import.meta.url)
const demoDirectory = new URL('../public/demo/', import.meta.url)
const zipEntries = {}

async function collect(relativePath) {
  const directory = new URL(relativePath + '/', sampleRoot)
  const entries = await readdir(directory, { withFileTypes: true })
  entries.sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    const entryPath = relativePath + '/' + entry.name
    if (entry.isDirectory() && entry.name !== 'target') {
      await collect(entryPath)
    } else if (entry.isFile()) {
      const bytes = await readFile(new URL(entryPath, sampleRoot))
      zipEntries[entryPath] = [bytes, { mtime: new Date(2000, 0, 1) }]
    }
  }
}

await collect('ecommerce-monolith')
await mkdir(demoDirectory, { recursive: true })
await writeFile(new URL('ecommerce', demoDirectory), zipSync(zipEntries, { level: 6 }))
const singleFile = await readFile(new URL('single-file/Pricing.java', sampleRoot))
await writeFile(new URL('java', demoDirectory), singleFile)
