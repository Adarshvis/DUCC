import { NextRequest, NextResponse } from 'next/server'
import { verifyOtp } from '@/grievance/otp'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const otpToken = String(body?.otpToken || '')
    const otp = String(body?.otp || '').trim()

    if (!otpToken || !/^\d{6}$/.test(otp)) {
      return NextResponse.json({ error: 'Please enter the 6-digit OTP.' }, { status: 400 })
    }

    const result = await verifyOtp(otpToken, otp)
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }
    return NextResponse.json({ verifiedToken: result.verifiedToken, email: result.email })
  } catch (err) {
    console.error('Grievance OTP verify error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
