import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import InlineContent from './InlineContent'

const renderInline = (content) =>
  render(
    <MemoryRouter>
      <p>
        <InlineContent content={content} />
      </p>
    </MemoryRouter>
  )

describe('InlineContent', () => {
  it('renders plain strings and bold parts', () => {
    renderInline(['ข้อความ ', { text: 'ตัวหนา', bold: true }, ' จบ'])

    expect(screen.getByText('ตัวหนา').tagName).toBe('STRONG')
    expect(screen.getByRole('paragraph')).toHaveTextContent('ข้อความ ตัวหนา จบ')
  })

  it.each(['/blog/wisdom-teeth', '/booking', '/services', '/contact'])('renders an internal link to %s', (href) => {
    renderInline([{ text: 'ลิงก์', href }])

    expect(screen.getByRole('link', { name: 'ลิงก์' })).toHaveAttribute('href', href)
  })

  it('renders a bold internal link', () => {
    renderInline([{ text: 'จองคิว', bold: true, href: '/booking' }])

    expect(screen.getByRole('link', { name: 'จองคิว' }).querySelector('strong')).not.toBeNull()
  })

  it.each([
    'https://example.com',
    '//example.com',
    'javascript:alert(1)',
    '/admin',
    '/blog/../login',
    '/blog/Upper',
    'booking',
  ])('keeps the text but drops the rejected href %s', (href) => {
    renderInline(['ก่อน ', { text: 'ห้ามลิงก์', href }])

    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByRole('paragraph')).toHaveTextContent('ก่อน ห้ามลิงก์')
  })

  it('ignores malformed parts instead of crashing', () => {
    renderInline(['ดี', null, { bold: true }, 42])

    expect(screen.getByRole('paragraph')).toHaveTextContent('ดี')
  })
})
