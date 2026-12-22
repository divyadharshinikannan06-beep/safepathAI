import { Resend } from 'resend'
import { OTP_PURPOSES } from '../utils/crypto.js'
import { badGateway, serviceUnavailable } from '../utils/errors.js'

function escapeHtml(text) {
  return String(text || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function buildOtpEmailContent({ purpose, name, otp, expiryMinutes }) {
  const displayName = String(name || '').trim() || 'there'
  const isReset = purpose === OTP_PURPOSES.PASSWORD_RESET

  const subject = isReset
    ? 'SafePath AI — Password reset verification code'
    : 'SafePath AI — Verify your email address'

  const heading = isReset ? 'Reset your password' : 'Verify your email address'
  const intro = isReset
    ? `Hi ${displayName}, we received a request to reset the password for your SafePath AI account.`
    : `Hi ${displayName}, thank you for creating a SafePath AI account. Use the verification code below to confirm your email.`
  const securityNote = isReset
    ? 'If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.'
    : 'If you did not create a SafePath AI account, you can safely ignore this email.'

  const text = [
    heading,
    '',
    intro,
    '',
    `Your 6-digit verification code: ${otp}`,
    `This code expires in ${expiryMinutes} minutes and can only be used once.`,
    '',
    securityNote,
  ].join('\n')

  const html = `
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#FAF9F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#263B35;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#FFFFFF;border:1px solid #E3EAE5;border-radius:16px;padding:28px;">
      <tr>
        <td>
          <div style="font-size:15px;font-weight:700;color:#263B35;margin-bottom:16px;">SafePath AI</div>
          <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;color:#263B35;">${escapeHtml(heading)}</h1>
          <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#465E56;">${escapeHtml(intro)}</p>
          <div style="background:#DCE9DF;border-radius:12px;padding:16px;text-align:center;margin-bottom:20px;">
            <span style="font-size:28px;font-weight:700;letter-spacing:8px;color:#263B35;">${escapeHtml(otp)}</span>
          </div>
          <p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#465E56;">
            This code expires in <strong>${expiryMinutes} minutes</strong> and works for a single verification only. Never share this code with anyone.
          </p>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#465E56;">${escapeHtml(securityNote)}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim()

  return { subject, html, text }
}

/**
 * Real Resend API email sender. Never simulates email delivery.
 */
export function createEmailService({ resendApiKey, resendFromEmail, clientFactory }) {
  const resendClient =
    resendApiKey && resendFromEmail
      ? clientFactory
        ? clientFactory(resendApiKey)
        : new Resend(resendApiKey)
      : null

  return {
    isConfigured() {
      return Boolean(resendApiKey && resendFromEmail && resendClient)
    },

    assertConfigured() {
      if (!resendApiKey || !resendFromEmail || !resendClient) {
        throw serviceUnavailable(
          'EMAIL_SERVICE_NOT_CONFIGURED',
          'Email delivery is not configured on the server. Set RESEND_API_KEY and RESEND_FROM_EMAIL in backend/.env.',
        )
      }
    },

    async sendOtpEmail({ to, name, otp, purpose, expiryMinutes }) {
      this.assertConfigured()

      const { subject, html, text } = buildOtpEmailContent({
        purpose,
        name,
        otp,
        expiryMinutes,
      })

      let response
      try {
        response = await resendClient.emails.send({
          from: resendFromEmail,
          to,
          subject,
          html,
          text,
        })
      } catch (error) {
        console.error('Resend API request failed:', error?.message || 'Unknown error')
        throw badGateway(
          'EMAIL_DELIVERY_FAILED',
          'Unable to send verification email right now. Please try again shortly.',
        )
      }

      if (response?.error) {
        console.error(
          'Resend API returned an error:',
          response.error?.name || 'ResendError',
          response.error?.message || '',
        )
        throw badGateway(
          'EMAIL_DELIVERY_FAILED',
          'Unable to deliver verification email right now. Check Resend sender/domain configuration and try again.',
        )
      }

      return { id: response?.data?.id || null }
    },

    async sendSosAlertEmail({
      to,
      contactName,
      requesterName,
      requesterEmail,
      customMessage,
      locationSnapshot = null,
      eventId,
    }) {
      this.assertConfigured()

      const safeContact = escapeHtml(contactName || 'Trusted Contact')
      const safeRequester = escapeHtml(requesterName || 'A SafePath AI user')
      const safeRequesterEmail = escapeHtml(requesterEmail || '')
      const safeMessage = escapeHtml(
        customMessage || 'Emergency assistance check-in requested.',
      )
      const locationBlockText = locationSnapshot
        ? `Shared location snapshot (approx. ${locationSnapshot.accuracyMeters ? `±${Math.round(locationSnapshot.accuracyMeters)} m` : 'GPS'}): ${locationSnapshot.lat}, ${locationSnapshot.lng}${locationSnapshot.mapsUrl ? ` (${locationSnapshot.mapsUrl})` : ''}`
        : 'Location was not shared with this SOS alert.'
      const locationBlockHtml = locationSnapshot
        ? `<p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#263B35;"><strong>Shared location snapshot:</strong> ${escapeHtml(`${locationSnapshot.lat}, ${locationSnapshot.lng}`)}${locationSnapshot.mapsUrl ? ` — <a href="${escapeHtml(locationSnapshot.mapsUrl)}" style="color:#263B35;font-weight:600;">OpenStreetMap link</a>` : ''}</p>`
        : '<p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#465E56;">No GPS coordinates were attached to this alert.</p>'

      const subject = `SafePath AI — Emergency Assistance Alert from ${String(requesterName || 'SafePath User').slice(0, 60)}`
      const text = [
        `Hi ${contactName || 'Trusted Contact'},`,
        '',
        `${requesterName || 'A SafePath AI user'}${requesterEmail ? ` (${requesterEmail})` : ''} confirmed a SafePath AI SOS assistance notification.`,
        '',
        `Message: ${customMessage}`,
        locationBlockText,
        '',
        `Reference ID: ${eventId}`,
        'Please try calling or messaging them directly right away to verify their status. If you cannot reach them and suspect an emergency, contact local emergency services (112 in India).',
      ].join('\n')

      const html = `
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#FAF9F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#263B35;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E3C2C2;border-radius:16px;padding:28px;">
      <tr>
        <td>
          <div style="font-size:13px;font-weight:700;color:#C65D5D;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;">SafePath AI • User-Confirmed SOS Alert</div>
          <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;color:#263B35;">${safeRequester} requested assistance</h1>
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#465E56;">Hi ${safeContact}, ${safeRequester}${safeRequesterEmail ? ` (${safeRequesterEmail})` : ''} explicitly confirmed sending this emergency check-in through SafePath AI.</p>
          <div style="background:#F6DDD2;border-radius:12px;padding:14px 16px;margin-bottom:16px;color:#263B35;font-size:14px;line-height:1.5;">
            <strong>Message:</strong> ${safeMessage}
          </div>
          ${locationBlockHtml}
          <p style="margin:0 0 12px 0;font-size:12px;line-height:1.5;color:#465E56;"><strong>Next step:</strong> Please call or message ${safeRequester} directly to confirm they are safe. SafePath AI cannot verify whether a recipient has read this email and does not dispatch police automatically.</p>
          <p style="margin:0;font-size:11px;color:#63776F;">Reference ID: ${escapeHtml(String(eventId || ''))}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim()

      let response
      try {
        response = await resendClient.emails.send({
          from: resendFromEmail,
          to,
          subject,
          html,
          text,
        })
      } catch (error) {
        console.error('Resend SOS email request failed:', error?.message || 'Unknown error')
        throw badGateway(
          'SOS_EMAIL_DELIVERY_FAILED',
          'Unable to reach Resend email service for SOS notification.',
        )
      }

      if (response?.error) {
        console.error(
          'Resend SOS email returned an error:',
          response.error?.name || 'ResendError',
          response.error?.message || '',
        )
        throw badGateway(
          'SOS_EMAIL_DELIVERY_FAILED',
          response.error?.message ||
            'Email provider declined SOS notification (check Resend verified domain configuration).',
        )
      }

      return { id: response?.data?.id || null }
    },

    async sendJourneyCheckInEmail({
      to,
      contactName,
      requesterName,
      requesterEmail,
      destinationLabel,
      estimatedArrivalLabel,
      customMessage,
      locationSnapshot = null,
      journeyId,
    }) {
      this.assertConfigured()

      const safeContact = escapeHtml(contactName || 'Trusted Contact')
      const safeRequester = escapeHtml(requesterName || 'A SafePath AI user')
      const safeRequesterEmail = escapeHtml(requesterEmail || '')
      const safeDestination = escapeHtml(
        destinationLabel || 'their destination',
      )
      const safeEta = escapeHtml(estimatedArrivalLabel || 'Unavailable')
      const safeMessage = escapeHtml(
        customMessage || 'Sharing a quick SafePath Journey Guardian check-in.',
      )

      const locationText = locationSnapshot
        ? `Approximate location snapshot: ${locationSnapshot.lat}, ${locationSnapshot.lng} (${locationSnapshot.mapsUrl || 'no map link'})`
        : 'Location coordinates were not included with this check-in.'
      const locationHtml = locationSnapshot
        ? `<p style="margin:0 0 12px 0;font-size:13px;color:#263B35;"><strong>Location snapshot:</strong> ${escapeHtml(`${locationSnapshot.lat}, ${locationSnapshot.lng}`)}${locationSnapshot.mapsUrl ? ` — <a href="${escapeHtml(locationSnapshot.mapsUrl)}" style="color:#263B35;font-weight:600;">OpenStreetMap snapshot</a>` : ''}</p>`
        : '<p style="margin:0 0 12px 0;font-size:13px;color:#465E56;">No live GPS coordinates were attached to this check-in.</p>'

      const subject = `SafePath AI — Journey Check-in from ${String(requesterName || 'SafePath User').slice(0, 60)}`
      const text = [
        `Hi ${contactName || 'Trusted Contact'},`,
        '',
        `${requesterName || 'A SafePath AI user'}${requesterEmail ? ` (${requesterEmail})` : ''} sent a single user-confirmed Journey Guardian status check-in.`,
        `Destination: ${destinationLabel || 'Not specified'}`,
        `Estimated arrival: ${estimatedArrivalLabel || 'Unavailable'}`,
        `Message: ${customMessage}`,
        locationText,
        '',
        `Journey ID: ${journeyId}`,
        'Note: This is a single manual check-in snapshot—there is no continuous live tracking link.',
      ].join('\n')

      const html = `
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#FAF9F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#263B35;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #C6D8CB;border-radius:16px;padding:28px;">
      <tr>
        <td>
          <div style="font-size:12px;font-weight:700;color:#466956;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;">SafePath AI • Journey Guardian Check-In</div>
          <h1 style="margin:0 0 10px 0;font-size:19px;line-height:1.3;color:#263B35;">Check-in from ${safeRequester}</h1>
          <p style="margin:0 0 12px 0;font-size:14px;line-height:1.5;color:#465E56;">Hi ${safeContact}, ${safeRequester}${safeRequesterEmail ? ` (${safeRequesterEmail})` : ''} confirmed sending you a single trip status check-in.</p>
          <div style="background:#DCE9DF;border-radius:12px;padding:12px 14px;margin-bottom:14px;font-size:13px;color:#263B35;">
            <p style="margin:0 0 4px 0;"><strong>Destination:</strong> ${safeDestination}</p>
            <p style="margin:0 0 6px 0;"><strong>Estimated arrival:</strong> ${safeEta}</p>
            <p style="margin:0;"><strong>Note:</strong> ${safeMessage}</p>
          </div>
          ${locationHtml}
          <p style="margin:0;font-size:11px;color:#63776F;">This is a one-time status snapshot (no continuous public tracking link). Reference: ${escapeHtml(String(journeyId || ''))}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim()

      let response
      try {
        response = await resendClient.emails.send({
          from: resendFromEmail,
          to,
          subject,
          html,
          text,
        })
      } catch (error) {
        console.error(
          'Resend Journey email request failed:',
          error?.message || 'Unknown error',
        )
        throw badGateway(
          'JOURNEY_EMAIL_DELIVERY_FAILED',
          'Unable to reach Resend email service for check-in delivery.',
        )
      }

      if (response?.error) {
        console.error(
          'Resend Journey email returned an error:',
          response.error?.name || 'ResendError',
          response.error?.message || '',
        )
        throw badGateway(
          'JOURNEY_EMAIL_DELIVERY_FAILED',
          response.error?.message ||
            'Email provider declined check-in email (check verified Resend domain setup).',
        )
      }

      return { id: response?.data?.id || null }
    },
  }
}
