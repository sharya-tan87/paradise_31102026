import { describe, expect, it } from 'vitest'
import { getServiceArticleSlug } from './serviceBlogLinks'

describe('getServiceArticleSlug', () => {
  it.each([
    [{ name: 'Teeth Cleaning', nameTh: 'ขูดหินปูน' }, 'scaling'],
    [{ name: 'Dental Filling', nameTh: 'อุดฟัน' }, 'tooth-filling'],
    [{ name: 'Tooth Extraction', nameTh: 'ถอนฟัน' }, 'tooth-extraction'],
    [{ name: 'Wisdom Tooth Removal' }, 'wisdom-teeth'],
    [{ name: 'Dental Implant', nameTh: 'รากฟันเทียม' }, 'dental-implants'],
    [{ name: 'Porcelain Veneer', nameTh: 'วีเนียร์เคลือบฟัน' }, 'veneers'],
    [{ name: 'Braces (Metal)' }, 'orthodontics'],
    [{ name: 'Clear Aligners' }, 'orthodontics'],
    [{ name: 'Pediatric Checkup' }, 'pediatric-dentistry'],
    [{ name: 'Crown', nameTh: 'ครอบฟัน' }, 'dental-crowns'],
    [{ name: 'Complete Denture' }, 'dentures'],
    [{ name: 'Post and Core' }, 'post-and-core'],
    [{ name: 'Scaling and Root Planing' }, 'root-planing'],
    [{ key: 'ortho' }, 'orthodontics'],
    [{ key: 'periodontics' }, 'root-planing'],
  ])('maps %j to %s', (service, slug) => {
    expect(getServiceArticleSlug(service)).toBe(slug)
  })

  it('leaves services without an article unlinked (root canal is not root planing)', () => {
    for (const service of [{ name: 'Root Canal Treatment', nameTh: 'รักษารากฟัน' }, { name: 'Teeth Whitening' }, { name: 'General Checkup' }, { key: 'general' }, { key: 'cosmetic' }, {}]) {
      expect(getServiceArticleSlug(service), JSON.stringify(service)).toBeNull()
    }
  })
})
