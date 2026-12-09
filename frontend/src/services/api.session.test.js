import axios from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import api, { AUTH_EXPIRED_EVENT, clearSession, getStoredUser, saveSession } from './api'

const START = { user: { id: 'u1', username: 'staff', role: 'staff' }, accessToken: 'old-access', refreshToken: 'old-refresh' }

const unauthorized = (config) =>
  Promise.reject(Object.assign(new Error('401'), {
    config,
    response: { status: 401, data: { success: false, message: 'Token expired', code: 'TOKEN_EXPIRED' }, config },
  }))

/** Replaces the transport: requests carrying `validToken` succeed, everything else is a 401. */
const fakeServer = (validToken) => {
  const seen = []
  api.defaults.adapter = (config) => {
    seen.push(config.headers.Authorization)
    if (config.headers.Authorization === `Bearer ${validToken}`) {
      return Promise.resolve({ data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config })
    }
    return unauthorized(config)
  }
  return seen
}

describe('api session refresh', () => {
  let originalAdapter
  let expired
  const onExpired = () => { expired += 1 }

  beforeEach(() => {
    originalAdapter = api.defaults.adapter
    expired = 0
    clearSession()
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
  })
  afterEach(() => {
    window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
    api.defaults.adapter = originalAdapter
    vi.restoreAllMocks()
    clearSession()
  })

  it('silently refreshes an expired access token and retries the request once', async () => {
    saveSession(START)
    const seen = fakeServer('new-access')
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: 'new-access', refreshToken: 'new-refresh', user: { role: 'staff' } } })

    const response = await api.get('/patients')

    expect(response.data).toEqual({ ok: true })
    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0][1]).toEqual({ refreshToken: 'old-refresh' })
    expect(seen).toEqual(['Bearer old-access', 'Bearer new-access'])
    expect(getStoredUser()).toMatchObject({ accessToken: 'new-access', refreshToken: 'new-refresh', username: 'staff' })
    expect(expired).toBe(0)
  })

  it('shares one refresh between simultaneous requests (a reused refresh token would end every session)', async () => {
    saveSession(START)
    fakeServer('new-access')
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: 'new-access', refreshToken: 'new-refresh' } })

    const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')])

    expect(results.every((r) => r.data.ok)).toBe(true)
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('reuses tokens another tab already rotated instead of presenting the old refresh token again', async () => {
    saveSession(START)
    fakeServer('rotated-access')
    const post = vi.spyOn(axios, 'post')
    // Another tab refreshes between this request being sent and its 401 arriving
    const adapter = api.defaults.adapter
    api.defaults.adapter = (config) => {
      if (config.headers.Authorization === 'Bearer old-access') {
        saveSession({ ...START, accessToken: 'rotated-access', refreshToken: 'rotated-refresh' })
      }
      return adapter(config)
    }

    const response = await api.get('/patients')

    expect(response.data.ok).toBe(true)
    expect(post).not.toHaveBeenCalled()
  })

  it('ends the session and announces it when the server rejects the refresh token', async () => {
    saveSession(START)
    fakeServer('never')
    vi.spyOn(axios, 'post').mockRejectedValue({ response: { status: 401, data: { message: 'Invalid refresh token' } } })

    await expect(api.get('/patients')).rejects.toMatchObject({ status: 401 })

    expect(getStoredUser()).toBeNull()
    expect(expired).toBe(1)
  })

  it('keeps the session when the refresh fails only because the network is down', async () => {
    saveSession(START)
    fakeServer('never')
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('Network Error'))

    await expect(api.get('/patients')).rejects.toMatchObject({ status: 0 })

    expect(getStoredUser()).toMatchObject({ accessToken: 'old-access', refreshToken: 'old-refresh' })
    expect(expired).toBe(0)
  })

  it('ends a session that has no refresh token to exchange', async () => {
    saveSession({ ...START, refreshToken: undefined })
    fakeServer('never')
    const post = vi.spyOn(axios, 'post')

    await expect(api.get('/patients')).rejects.toMatchObject({ status: 401 })

    expect(post).not.toHaveBeenCalled()
    expect(getStoredUser()).toBeNull()
    expect(expired).toBe(1)
  })

  it('does not try to refresh a rejected login, and never sends a stale token with it', async () => {
    saveSession(START)
    const seen = fakeServer('never')
    const post = vi.spyOn(axios, 'post')

    await expect(api.post('/auth/login', { username: 'x', password: 'y' })).rejects.toMatchObject({ status: 401 })

    expect(post).not.toHaveBeenCalled()
    expect(seen).toEqual([undefined])
    expect(expired).toBe(0)
  })
})
