export type BlockUserStatus = 'pending' | 'active' | 'paused' | 'suspended' | 'banned' | 'deactivated';
export type BlockSubStatus = 'active' | 'expired' | 'overdue';

/** Why the daily log can't be submitted, or null when it can. Same rules as isSubmitBlocked in home.tsx. */
export function blockedMessage(
  userStatus: BlockUserStatus | null,
  subStatus: BlockSubStatus | null
): { title: string; body: string } | null {
  if (!userStatus) return null;
  if (userStatus === 'paused')
    return { title: 'Logging is paused', body: 'Your coach paused your plan. Message your coach to resume.' };
  if (userStatus === 'suspended' || userStatus === 'banned' || userStatus === 'deactivated')
    return { title: 'Logging is off', body: 'This account can’t submit logs. Contact support.' };
  if (subStatus === 'expired')
    return { title: 'Subscription expired', body: 'Renew your subscription to keep logging.' };
  if (subStatus === 'overdue')
    return { title: 'Payment overdue', body: 'Settle your payment to keep logging.' };
  return null;
}
