import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import i18n from '../i18n'
import StatusBadge, { RoleBadge } from './StatusBadge'
import { getStatusDefinition } from './clinical/status'

describe('StatusBadge', () => {
  it('shows the translated label of a known status', () => {
    const { labelKey } = getStatusDefinition('request', 'pending')

    render(<StatusBadge status="pending" />)

    const label = i18n.t(labelKey)
    expect(label).not.toBe(labelKey)
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('shows the raw value of a status it does not know', () => {
    render(<StatusBadge type="appointment" status="rescheduled" />)

    expect(screen.getByText('rescheduled')).toBeInTheDocument()
  })
  it('is text-xs by default and text-sm at size md', () => {
    const { rerender } = render(<StatusBadge status="confirmed" />)
    const label = i18n.t(getStatusDefinition('request', 'confirmed').labelKey)
    expect(screen.getByText(label)).toHaveClass('text-xs')

    rerender(<StatusBadge status="confirmed" size="md" />)
    expect(screen.getByText(label)).toHaveClass('text-sm')
  })

  it('shows a pending request in a neutral tone, with patient wording for patients', () => {
    render(<StatusBadge status="pending" audience="patient" size="md" />)
    const badge = screen.getByText(i18n.t('status.patient.pending'))
    expect(badge.className).not.toMatch(/status-warning/)
  })

  it('supports invoice statuses', () => {
    render(<StatusBadge type="invoice" status="paid" />)
    expect(screen.getByText(i18n.t('viewPatient.paymentStatus.paid'))).toBeInTheDocument()
  })
})

describe('RoleBadge', () => {
  it('shows the translated role as a rounded pill', () => {
    render(<RoleBadge role="dentist" />)
    const badge = screen.getByText(i18n.t('staffDashboard.role.dentist'))
    expect(badge).toHaveClass('rounded-full', 'text-xs')
  })

  it('shows the raw value of an unknown role', () => {
    render(<RoleBadge role="intern" />)
    expect(screen.getByText('intern')).toBeInTheDocument()
  })
})
