import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import i18n from '../i18n'
import StatusBadge from './StatusBadge'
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
})
