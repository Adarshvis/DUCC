import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@/payload.config'
import { isMailConfigured } from '@/lib/mailer'
import { getGrievanceSettings, sendGrievanceOtpEmail } from '@/grievance/server'
import { cooldownRemaining, issueOtp, normalizeEmail, otpTestModeAllowed } from '@/grievance/otp'

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const email = normalizeEmail(String(body?.email || ''))
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 })
    }

    const payload = await getPayload({ config })
    const settings = await getGrievanceSettings(payload)
    if (!settings.otp.enabled) {
      return NextResponse.json({ error: 'Email verification is not enabled.' }, { status: 400 })
    }

    const wait = cooldownRemaining(email, settings.otp.resendCooldownSeconds)
    if (wait > 0) {
      return NextResponse.json(
        { error: `Please wait ${wait} seconds before requesting a new OTP.`, retryAfter: wait },
        { status: 429 },
      )
    }

    const mailReady = isMailConfigured()
    if (!mailReady && !otpTestModeAllowed()) {
      payload.logger.error('[Grievance] OTP requested but SMTP is not configured')
      return NextResponse.json(
        { error: 'Email service is unavailable. Please try again later.' },
        { status: 503 },
      )
    }

    const { code, token } = await issueOtp(email, settings.otp.expiryMinutes)

    if (mailReady) {
      try {
        await sendGrievanceOtpEmail(settings, email, code)
      } catch (err) {
        payload.logger.error(`[Grievance] OTP email failed: ${String(err)}`)
        if (!otpTestModeAllowed()) {
          return NextResponse.json(
            { error: 'Could not send the OTP email. Please try again.' },
            { status: 502 },
          )
        }
        return NextResponse.json({
          otpToken: token,
          devOtp: code,
          cooldownSeconds: settings.otp.resendCooldownSeconds,
        })
      }
      return NextResponse.json({
        otpToken: token,
        cooldownSeconds: settings.otp.resendCooldownSeconds,
      })
    }

    // Local test mode: SMTP not configured, show the code on screen.
    return NextResponse.json({
      otpToken: token,
      devOtp: code,
      cooldownSeconds: settings.otp.resendCooldownSeconds,
    })
  } catch (err) {
    console.error('Grievance OTP send error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
