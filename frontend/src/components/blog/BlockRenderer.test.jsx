import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import BlockRenderer from './BlockRenderer'
import { getReadingMinutes, getTocItems, headingId } from './blogUtils'

const renderBlocks = (blocks) =>
  render(
    <MemoryRouter>
      <BlockRenderer blocks={blocks} />
    </MemoryRouter>
  )

afterEach(() => vi.restoreAllMocks())

describe('BlockRenderer', () => {
  it('renders headings with index-based anchor ids', () => {
    renderBlocks([
      { type: 'heading', level: 2, text: 'ถอนฟันอันตรายไหม?' },
      { type: 'heading', level: 3, text: 'ข้อควรระวัง' },
    ])

    expect(screen.getByRole('heading', { level: 2, name: 'ถอนฟันอันตรายไหม?' })).toHaveAttribute('id', headingId(0))
    expect(screen.getByRole('heading', { level: 3, name: 'ข้อควรระวัง' })).toHaveAttribute('id', headingId(1))
  })

  it('renders paragraphs with inline content', () => {
    renderBlocks([{ type: 'paragraph', content: ['ดูแล ', { text: 'ฟันคุด', href: '/blog/wisdom-teeth' }] }])

    expect(screen.getByRole('link', { name: 'ฟันคุด' })).toHaveAttribute('href', '/blog/wisdom-teeth')
  })

  it('renders unordered and ordered lists', () => {
    renderBlocks([
      { type: 'list', ordered: false, items: [['ข้อหนึ่ง'], ['ข้อ ', { text: 'สอง', bold: true }]] },
      { type: 'list', ordered: true, items: [['ขั้นแรก'], ['ขั้นสอง']] },
    ])

    const [bullets, steps] = screen.getAllByRole('list')
    expect(bullets.tagName).toBe('UL')
    expect(within(bullets).getAllByRole('listitem')).toHaveLength(2)
    expect(steps.tagName).toBe('OL')
    expect(within(steps).getAllByRole('listitem')).toHaveLength(2)
  })

  it('renders an image lazily with its alt text, natural size and caption', () => {
    renderBlocks([
      { type: 'image', src: 'img/blog/scaling/image1.jpg', alt: 'ภาพขูดหินปูน', caption: 'ก่อนและหลัง' },
    ])

    const image = screen.getByRole('img', { name: 'ภาพขูดหินปูน' })
    expect(image).toHaveAttribute('src', expect.stringMatching(/img\/blog\/scaling\/image1\.jpg$/))
    expect(image).toHaveAttribute('loading', 'lazy')
    expect(image).toHaveAttribute('width')
    expect(image).toHaveAttribute('height')
    expect(image).toHaveClass('max-w-full')
    expect(screen.getByText('ก่อนและหลัง').tagName).toBe('FIGCAPTION')
  })

  it('renders a price list as label / price pairs', () => {
    renderBlocks([{ type: 'priceList', items: [{ label: 'ถอนฟันธรรมดา', price: '800–1,200 บาท' }] }])

    expect(screen.getByText('ถอนฟันธรรมดา').tagName).toBe('DT')
    expect(screen.getByText('800–1,200 บาท').tagName).toBe('DD')
  })

  it('renders a table inside a keyboard-scrollable region', () => {
    renderBlocks([{ type: 'table', headers: ['บริการ', 'ราคา'], rows: [['อุดฟัน', '500 บาท']] }])

    const region = screen.getByRole('region')
    expect(region).toHaveAttribute('tabindex', '0')
    expect(within(region).getByRole('columnheader', { name: 'บริการ' })).toBeInTheDocument()
    expect(within(region).getByRole('cell', { name: '500 บาท' })).toBeInTheDocument()
  })

  it('renders nothing for unknown block types and warns once in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { container } = renderBlocks([{ type: 'video' }, { type: 'video' }])

    expect(container).toBeEmptyDOMElement()
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('handles an article with zero blocks', () => {
    expect(renderBlocks([]).container).toBeEmptyDOMElement()
    expect(renderBlocks(undefined).container).toBeEmptyDOMElement()
  })
})

describe('blogUtils', () => {
  it('builds the table of contents from h2 headings only', () => {
    const blocks = [
      { type: 'paragraph', content: ['x'] },
      { type: 'heading', level: 2, text: 'หนึ่ง' },
      { type: 'heading', level: 3, text: 'ย่อย' },
      { type: 'heading', level: 2, text: 'สอง' },
    ]

    expect(getTocItems(blocks)).toEqual([
      { id: 'section-1', text: 'หนึ่ง' },
      { id: 'section-3', text: 'สอง' },
    ])
  })

  it('estimates reading time from text length with a one minute floor', () => {
    expect(getReadingMinutes([])).toBe(1)
    expect(getReadingMinutes([{ type: 'paragraph', content: ['ก'.repeat(1800)] }])).toBe(2)
    expect(getReadingMinutes([{ type: 'paragraph', content: ['ก'.repeat(1801)] }])).toBe(3)
  })
})
