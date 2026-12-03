import { Resend } from 'resend'

export interface SendMessageDigestEmailParams {
  to: string
  recipientName: string
  items: { senderName: string; preview: string }[]
}

export interface SendMessageDigestEmailResult {
  sent: boolean
  reason?: string
}

export async function sendMessageDigestEmail({
  to,
  recipientName,
  items,
}: SendMessageDigestEmailParams): Promise<SendMessageDigestEmailResult> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    return { sent: false, reason: 'Email service is not configured.' }
  }

  const from = process.env.EMAIL_FROM ?? 'onboarding@resend.dev'
  const resend = new Resend(apiKey)

  const count = items.length
  const lines = items.map((item) => `- ${item.senderName}: ${item.preview}`)

  try {
    const { error } = await resend.emails.send({
      from,
      to,
      subject: `You have ${count} unread message${count === 1 ? '' : 's'}`,
      text: [
        `Hi ${recipientName},`,
        '',
        `You have ${count} unread message${count === 1 ? '' : 's'}:`,
        '',
        ...lines,
        '',
        'Reply on your CoachOS dashboard at /messages.',
      ].join('\n'),
    })

    if (error) {
      return { sent: false, reason: 'Email provider rejected the send request.' }
    }
    return { sent: true }
  } catch {
    return { sent: false, reason: 'Email send failed.' }
  }
}
