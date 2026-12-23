import assert from 'node:assert/strict'
import test from 'node:test'
import { createEmailService } from '../src/services/emailService.js'
import { OTP_PURPOSES } from '../src/utils/crypto.js'

test('emailService refuses to simulate email delivery when Resend is unconfigured', async () => {
  const emailService = createEmailService({
    resendApiKey: '',
    resendFromEmail: '',
  })

  assert.throws(() => emailService.assertConfigured(), {
    code: 'EMAIL_SERVICE_NOT_CONFIGURED',
    statusCode: 503,
  })

  const liveClientInit = createEmailService({
    resendApiKey: 're_mock_init_key',
    resendFromEmail: 'SafePath AI <onboarding@resend.dev>',
  })
  assert.equal(liveClientInit.isConfigured(), true)

  await assert.rejects(
    () =>
      emailService.sendOtpEmail({
        to: 'user@example.com',
        name: 'Traveler',
        otp: '123456',
        purpose: OTP_PURPOSES.REGISTER,
        expiryMinutes: 5,
      }),
    {
      code: 'EMAIL_SERVICE_NOT_CONFIGURED',
      statusCode: 503,
    },
  )
})

test('emailService forwards formatted HTML/text email to Resend and escapes HTML names', async () => {
  const captured = []
  const emailService = createEmailService({
    resendApiKey: 're_live_mock_key',
    resendFromEmail: 'SafePath AI <no-reply@safepath.example>',
    clientFactory: () => ({
      emails: {
        async send(payload) {
          captured.push(payload)
          return { data: { id: 'email_123' }, error: null }
        },
      },
    }),
  })

  const res = await emailService.sendOtpEmail({
    to: 'user@example.com',
    name: '<script>alert(1)</script>',
    otp: '654321',
    purpose: OTP_PURPOSES.PASSWORD_RESET,
    expiryMinutes: 5,
  })

  assert.equal(res.id, 'email_123')
  assert.equal(captured.length, 1)
  assert.equal(captured[0].to, 'user@example.com')
  assert.match(captured[0].subject, /Password reset/i)
  assert.match(captured[0].text, /654321/)
  assert.match(captured[0].text, /5 minutes/)
  assert.equal(captured[0].html.includes('<script>'), false)
  assert.equal(
    captured[0].html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'),
    true,
  )
})

test('emailService propagates Resend API failures instead of pretending success', async () => {
  const emailService = createEmailService({
    resendApiKey: 're_live_mock_key',
    resendFromEmail: 'SafePath AI <no-reply@safepath.example>',
    clientFactory: () => ({
      emails: {
        async send() {
          return {
            data: null,
            error: { name: 'validation_error', message: 'Domain not verified' },
          }
        },
      },
    }),
  })

  await assert.rejects(
    () =>
      emailService.sendOtpEmail({
        to: 'user@example.com',
        name: 'Traveler',
        otp: '123456',
        purpose: OTP_PURPOSES.REGISTER,
        expiryMinutes: 5,
      }),
    {
      code: 'EMAIL_DELIVERY_FAILED',
      statusCode: 502,
    },
  )
})
