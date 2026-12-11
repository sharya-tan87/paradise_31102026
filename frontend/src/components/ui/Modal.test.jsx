import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import Modal from './Modal'
import FieldLabel from './FieldLabel'

const renderModal = (props = {}, body = null) =>
  render(
    <Modal open onClose={vi.fn()} title="Edit patient" {...props}>
      {body}
    </Modal>,
  )

describe('Modal', () => {
  it('is labelled by its title', async () => {
    renderModal()
    expect(await screen.findByRole('dialog', { name: 'Edit patient' })).toBeInTheDocument()
  })

  it('focuses the first form field when the body has one', async () => {
    renderModal(
      {},
      <form>
        <label htmlFor="hn">HN</label>
        <input id="hn" type="hidden" />
        <label htmlFor="name">Name</label>
        <input id="name" />
        <input id="phone" />
      </form>,
    )
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Name')))
  })

  it('prefers an element marked data-autofocus', async () => {
    renderModal(
      {},
      <>
        <input aria-label="first" />
        <textarea aria-label="notes" data-autofocus />
      </>,
    )
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('notes')))
  })

  it("keeps Headless UI's default focus inside the dialog when there are no fields", async () => {
    renderModal({}, <p>Are you sure?</p>)
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    expect(screen.getByRole('button', { name: i18n.t('modal.close') })).toBeInTheDocument()
  })

  it('moves focus to an error when it appears and when it changes', async () => {
    const body = <input aria-label="Name" />
    const { rerender } = renderModal({}, body)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Name')))

    rerender(
      <Modal open onClose={vi.fn()} title="Edit patient" error={{ message: 'Could not save', details: [{ field: 'phone', message: 'Phone is invalid' }] }}>
        {body}
      </Modal>,
    )
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Phone is invalid')
    expect(alert).toHaveAttribute('tabindex', '-1')
    await waitFor(() => expect(document.activeElement).toBe(alert))

    screen.getByLabelText('Name').focus()
    rerender(
      <Modal open onClose={vi.fn()} title="Edit patient" error="Network error">
        {body}
      </Modal>,
    )
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('alert')))
    expect(screen.getByRole('alert')).toHaveTextContent('Network error')
  })
})

describe('FieldLabel', () => {
  it('labels its field and hides the required marker from screen readers', () => {
    render(
      <>
        <FieldLabel htmlFor="email" required>
          Email
        </FieldLabel>
        <input id="email" required />
      </>,
    )
    expect(screen.getByLabelText(/Email/)).toHaveAttribute('id', 'email')
    expect(screen.getByText('*')).toHaveAttribute('aria-hidden', 'true')
  })

  it('has no marker when not required', () => {
    render(<FieldLabel htmlFor="notes">Notes</FieldLabel>)
    expect(screen.queryByText('*')).not.toBeInTheDocument()
  })
})
