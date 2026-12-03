// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import imageSizes from './imageSizes.json'

const IMAGE_ROOT = fileURLToPath(new URL('../../../public/img/blog/', import.meta.url))

// Reads [width, height] from the header of a PNG or JPEG file
const readSize = (bytes) => {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  let offset = 2
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = bytes[offset + 1]
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isFrame) return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)]
    offset += 2 + bytes.readUInt16BE(offset + 2)
  }
  throw new Error('unsupported image')
}

describe('blog image size manifest', () => {
  // The manifest gives <img> its natural width/height (no layout shift, no upscaling),
  // so it must describe exactly the files that are on disk.
  it('lists every image under public/img/blog with its real dimensions', () => {
    const onDisk = {}
    for (const slug of readdirSync(IMAGE_ROOT)) {
      for (const file of readdirSync(`${IMAGE_ROOT}${slug}`)) {
        onDisk[`img/blog/${slug}/${file}`] = readSize(readFileSync(`${IMAGE_ROOT}${slug}/${file}`))
      }
    }
    expect(imageSizes).toEqual(onDisk)
  })
})
