import { NextResponse, connection } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { Admin } from '@/models/Admin';
import {
  ADMIN_COOKIE_NAME,
  getAdminSession,
  signAdminToken,
} from '@/lib/adminAuth';
import {
  generateFourDigitOtp,
  isDevelopmentMode,
  sendOtpEmail,
} from '@/lib/mailer';

export async function GET() {
  await connection();
  try {
    await connectToDatabase();
    const session = await getAdminSession();

    if (!session) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    const adminDoc = await Admin.findOne({ email: session.email, isActive: true })
      .select('name email role')
      .lean();

    if (!adminDoc) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    return NextResponse.json({
      authenticated: true,
      admin: {
        id: adminDoc._id.toString(),
        name: adminDoc.name,
        email: adminDoc.email,
        role: adminDoc.role,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ authenticated: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await connectToDatabase();
    const body = await request.json();
    const action = body.action || (body.otp ? 'verify_otp' : 'send_otp');
    const email = (body.email || '').trim().toLowerCase();

    if (!email) {
      return NextResponse.json(
        { success: false, error: 'Admin email zaroori hai' },
        { status: 400 }
      );
    }

    const admin = await Admin.findOne({ email, isActive: true });
    if (!admin) {
      return NextResponse.json(
        { success: false, error: 'Is email se koi authorized Admin account nahi hai.' },
        { status: 401 }
      );
    }

    // Step 1: Send / Resend 4-digit OTP
    if (action === 'send_otp') {
      const isResend = Boolean(body.isResend);
      const otpCode = generateFourDigitOtp();
      const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      admin.otpCode = otpCode;
      admin.otpExpiresAt = otpExpiresAt;
      await admin.save();

      await sendOtpEmail({
        to: admin.email,
        name: admin.name,
        otp: otpCode,
        isResend,
      });

      const isDev = isDevelopmentMode();
      return NextResponse.json({
        success: true,
        message: isDev
          ? isResend
            ? 'Naya Admin OTP resend ho gaya hai (Dev Mode: 1234)!'
            : 'Admin OTP ready hai (Dev Mode: 1234)!'
          : isResend
          ? 'Naya Admin OTP aapke email par resend kar diya gaya hai!'
          : 'Admin OTP aapke email par bhej diya gaya hai!',
      });
    }

    // Step 2: Verify 4-digit OTP & Login
    if (action === 'verify_otp') {
      const cleanOtp = String(body.otp || '').trim();
      if (!cleanOtp || cleanOtp.length < 4) {
        return NextResponse.json(
          { success: false, error: 'Kripya pura 4-digit OTP daalein' },
          { status: 400 }
        );
      }

      if (isDevelopmentMode()) {
        if (cleanOtp !== '1234') {
          return NextResponse.json(
            { success: false, error: 'Galat OTP! Dev Mode me sahi OTP 1234 daalein.' },
            { status: 400 }
          );
        }
      } else {
        if (!admin.otpCode || !admin.otpExpiresAt) {
          return NextResponse.json(
            { success: false, error: 'Koi active OTP nahi mila. Kripya Resend OTP karein.' },
            { status: 400 }
          );
        }
        if (new Date() > new Date(admin.otpExpiresAt)) {
          return NextResponse.json(
            { success: false, error: 'OTP expire ho gaya hai! Kripya Resend OTP karein.' },
            { status: 400 }
          );
        }
        if (cleanOtp !== admin.otpCode) {
          return NextResponse.json(
            { success: false, error: 'Galat OTP! Kripya apna email check karke sahi OTP daalein.' },
            { status: 400 }
          );
        }
      }

      await Admin.updateOne(
        { _id: admin._id },
        {
          $set: { lastLoginAt: new Date() },
          $unset: { otpCode: 1, otpExpiresAt: 1 },
        }
      );

      const token = signAdminToken(admin.email, admin._id.toString());
      const response = NextResponse.json({
        success: true,
        admin: {
          id: admin._id.toString(),
          name: admin.name,
          email: admin.email,
          role: admin.role,
        },
      });

      response.cookies.set(ADMIN_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
      });

      return response;
    }

    return NextResponse.json(
      { success: false, error: 'Invalid auth action' },
      { status: 400 }
    );
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
