import { blockedMessage } from '../submitBlock';

describe('blockedMessage', () => {
  it('is null for healthy or unknown accounts', () => {
    expect(blockedMessage(null, null)).toBeNull();
    expect(blockedMessage('active', 'active')).toBeNull();
    expect(blockedMessage('pending', null)).toBeNull();
  });
  it('explains each blocked state', () => {
    expect(blockedMessage('paused', 'active')?.title).toBe('Logging is paused');
    for (const s of ['suspended', 'banned', 'deactivated'] as const)
      expect(blockedMessage(s, 'active')?.title).toBe('Logging is off');
    expect(blockedMessage('active', 'expired')?.title).toBe('Subscription expired');
    expect(blockedMessage('active', 'overdue')?.title).toBe('Payment overdue');
  });
});
