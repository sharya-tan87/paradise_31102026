import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import api from './api'
import th from '../locales/th.json'
import en from '../locales/en.json'
import { errorMessageFor, localizeApiError, localizeDetail } from './errorMessages'

const keysOf = (object, prefix = '') =>
  Object.entries(object).flatMap(([key, value]) =>
    value && typeof value === 'object' ? keysOf(value, `${prefix}${key}.`) : [`${prefix}${key}`])

describe('error code localisation', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('th')
  })

  it('translates a known code into Thai and keeps the server text', () => {
    const error = localizeApiError({ status: 409, code: 'USERNAME_TAKEN', message: 'Username already exists', details: [] })
    expect(error.message).toBe(th.errors.codes.USERNAME_TAKEN)
    expect(error.serverMessage).toBe('Username already exists')
    expect(error.code).toBe('USERNAME_TAKEN')
  })

  it('follows the active language', async () => {
    await i18n.changeLanguage('en')
    expect(errorMessageFor({ code: 'USER_HAS_RELATED_RECORDS', message: 'x' })).toBe(en.errors.codes.USER_HAS_RELATED_RECORDS)
  })

  it('falls back to the server message, then to the generic Thai message', () => {
    expect(errorMessageFor({ code: 'SOMETHING_NEW', message: 'Server says no' })).toBe('Server says no')
    expect(errorMessageFor({ code: null, message: '' })).toBe(th.errors.generic)
    expect(errorMessageFor({ code: 'not a code', message: undefined })).toBe(th.errors.generic)
    expect(errorMessageFor(null)).toBe(th.errors.generic)
  })

  it('translates validation details with the field label and the limit', () => {
    expect(localizeDetail({ field: 'username', code: 'FIELD_REQUIRED', message: 'username is required' }))
      .toMatchObject({ field: 'username', message: 'กรุณากรอกชื่อผู้ใช้', serverMessage: 'username is required' })
    expect(localizeDetail({ field: 'vendor', code: 'FIELD_TOO_LONG', limit: 255, message: 'too long' }).message)
      .toBe('ผู้ขายต้องไม่เกิน 255 ตัวอักษร')
    expect(localizeDetail({ field: 'appointmentDetails.startTime', code: 'FIELD_REQUIRED', message: 'x' }).message)
      .toBe('กรุณากรอกเวลาเริ่ม')
    // An unknown field gets a neutral label instead of an English field name.
    expect(localizeDetail({ field: 'mysteryField', code: 'FIELD_INVALID', message: 'x' }).message).toBe('ข้อมูลไม่ถูกต้อง')
    // Unknown detail codes keep the server message.
    expect(localizeDetail({ field: 'x', code: 'NEW_RULE', message: 'Server detail' }).message).toBe('Server detail')
  })

  it('has the same codes, field names and audit labels in Thai and English', () => {
    expect(keysOf(th.errors).sort()).toEqual(keysOf(en.errors).sort())
    expect(keysOf(th.auditLog).sort()).toEqual(keysOf(en.auditLog).sort())
    expect(Object.keys(th.errors.codes).length).toBeGreaterThan(100)
  })
})

describe('API failures reach pages already translated', () => {
  const originalAdapter = api.defaults.adapter
  afterEach(() => {
    api.defaults.adapter = originalAdapter
  })

  const failWith = (status, data) => {
    api.defaults.adapter = (config) => Promise.reject(Object.assign(new Error('Request failed'), {
      config,
      response: { status, data, headers: {}, config }
    }))
  }

  it('normalises and localises the error body', async () => {
    await i18n.changeLanguage('th')
    failWith(409, {
      success: false,
      code: 'VALIDATION_FAILED',
      message: 'Validation failed',
      details: [{ field: 'email', code: 'FIELD_INVALID_EMAIL', message: 'email must be a valid email' }]
    })

    await expect(api.post('/admin/users', {})).rejects.toMatchObject({
      status: 409,
      code: 'VALIDATION_FAILED',
      message: th.errors.codes.VALIDATION_FAILED,
      details: [{ field: 'email', message: th.errors.codes.FIELD_INVALID_EMAIL }]
    })
  })

  it('keeps an uncoded server message (older servers)', async () => {
    await i18n.changeLanguage('th')
    failWith(400, { success: false, message: 'Plain old message' })
    await expect(api.get('/anything')).rejects.toMatchObject({ status: 400, code: null, message: 'Plain old message' })
  })
})
