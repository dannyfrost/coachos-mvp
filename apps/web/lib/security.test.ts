import { describe, it, expect } from 'vitest'
import { bearerMatches, secretEquals, isAllowedPushEndpoint, STORAGE_PATH_REGEX, EXPO_TOKEN_REGEX, overLimit, canClaimSubscription } from './security'

const U = '00000000-0000-0000-0000-000000000000'

describe('security helpers', () => {
  it('compares secrets and fails closed', () => {
    expect(bearerMatches('Bearer abc', 'abc')).toBe(true)
    expect(bearerMatches('Bearer abd', 'abc')).toBe(false)
    expect(bearerMatches('abc', 'abc')).toBe(false)
    expect(bearerMatches('Bearer ', undefined)).toBe(false)
    expect(secretEquals('', '')).toBe(false)
  })

  it('rejects dot segments in storage paths', () => {
    expect(STORAGE_PATH_REGEX.test(`${U}/${U}/photo.jpg`)).toBe(true)
    expect(STORAGE_PATH_REGEX.test(`${U}/${U}/..`)).toBe(false)
    expect(STORAGE_PATH_REGEX.test(`${U}/${U}/.`)).toBe(false)
  })

  it('allows only real push services', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true)
    expect(isAllowedPushEndpoint('https://web.push.apple.com/x')).toBe(true)
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true)
    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/x')).toBe(false)
    expect(isAllowedPushEndpoint('https://169.254.169.254/')).toBe(false)
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com.evil.test/')).toBe(false)
  })

  it('moves a push subscription only with its keys', () => {
    const old = { user_id: 'a', p256dh: 'key', auth: 'secret' }
    expect(canClaimSubscription(null, old)).toBe(true)
    expect(canClaimSubscription(old, { ...old, p256dh: 'new', auth: 'new' })).toBe(true)
    expect(canClaimSubscription(old, { ...old, user_id: 'b' })).toBe(true)
    expect(canClaimSubscription(old, { user_id: 'b', p256dh: 'key', auth: 'guess' })).toBe(false)
  })

  it('validates Expo tokens', () => {
    expect(EXPO_TOKEN_REGEX.test('ExponentPushToken[abc123]')).toBe(true)
    expect(EXPO_TOKEN_REGEX.test('anything')).toBe(false)
  })

  it('limits when the database says so, and fails open on error', async () => {
    const db = (data: unknown, error: unknown) => ({ rpc: async () => ({ data, error }) })
    expect(await overLimit(db(false, null), 'k', 1, 60)).toBe(true)
    expect(await overLimit(db(true, null), 'k', 1, 60)).toBe(false)
    expect(await overLimit(db(null, new Error('down')), 'k', 1, 60)).toBe(false)
  })
})
