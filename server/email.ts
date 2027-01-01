import {
  COMPANY_NAME,
  OFFICIAL_MPESA_TILL,
  type BookingRecord,
  type PaymentRecord,
  type Vehicle,
} from '../src/types.ts';

export const DEFAULT_SENDER_EMAIL = 'bookingsgrentalcars@gmail.com';
const MAILTRAP_SEND_ENDPOINT = 'https://send.api.mailtrap.io/api/send';
const BREVO_HTTPS_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const RESEND_HTTPS_ENDPOINT = 'https://api.resend.com/emails';
const EMAIL_TIMEOUT_MS = 12000;
const SAFE_INBOX_ID = /^\d+$/;

export type EmailProviderName = 'MAILTRAP_HTTPS' | 'BREVO_HTTPS' | 'RESEND_HTTPS' | 'NONE';

export interface EmailDeliveryResult {
  status: 'SENT' | 'NOT_CONFIGURED' | 'FAILED';
  recipient: string;
  provider?: EmailProviderName;
  error?: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatKes(amount: number): string {
  return `KES ${Number(amount || 0).toLocaleString('en-KE')}`;
}

export function getSenderEmail(): string {
  return (process.env.EMAIL_FROM || '').trim() || DEFAULT_SENDER_EMAIL;
}

function getSenderName(): string {
  return (process.env.EMAIL_FROM_NAME || '').trim() || COMPANY_NAME;
}

export function getEmailProvider(): EmailProviderName {
  if ((process.env.MAILTRAP_API_TOKEN || '').trim()) {
    return 'MAILTRAP_HTTPS';
  }
  if ((process.env.BREVO_API_KEY || '').trim()) {
    return 'BREVO_HTTPS';
  }
  if ((process.env.RESEND_API_KEY || '').trim()) {
    return 'RESEND_HTTPS';
  }
  return 'NONE';
}

export function isEmailConfigured(): boolean {
  return getEmailProvider() !== 'NONE';
}

function wrapEmailLayout(title: string, bodyHtml: string): string {
  const sender = escapeHtml(getSenderEmail());
  const company = escapeHtml(getSenderName());
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f8f9fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <div style="max-width:600px;margin:24px auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#0f172a;padding:22px 28px;">
        <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">${company}</p>
        <p style="margin:4px 0 0;font-size:12px;color:#6ee7b7;">Official M-Pesa Till: ${escapeHtml(OFFICIAL_MPESA_TILL)}</p>
      </div>
      <div style="padding:28px;">
        <h1 style="margin:0 0 14px;font-size:20px;font-weight:700;color:#0f172a;">${escapeHtml(title)}</h1>
        ${bodyHtml}
      </div>
      <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 28px;font-size:12px;color:#64748b;">
        <p style="margin:0;">Questions? Reply to this email or contact <a href="mailto:${sender}" style="color:#047857;text-decoration:none;">${sender}</a>.</p>
        <p style="margin:4px 0 0;">&copy; ${new Date().getFullYear()} ${company}. Never send payments to personal phone numbers.</p>
      </div>
    </div>
  </body>
</html>`;
}

async function sendViaMailtrapHttps(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  apiToken: string;
}): Promise<EmailDeliveryResult> {
  const senderEmail = getSenderEmail();
  const senderName = getSenderName();
  const inboxId = (process.env.MAILTRAP_INBOX_ID || '').trim();

  if (inboxId && !SAFE_INBOX_ID.test(inboxId)) {
    return {
      status: 'FAILED',
      recipient: params.to,
      provider: 'MAILTRAP_HTTPS',
      error: 'MAILTRAP_INBOX_ID must contain digits only.',
    };
  }

  const endpoint = inboxId
    ? `https://sandbox.api.mailtrap.io/api/send/${inboxId}`
    : MAILTRAP_SEND_ENDPOINT;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: { email: senderEmail, name: senderName },
      to: [{ email: params.to }],
      subject: params.subject,
      text: params.text,
      html: params.html,
      category: 'Booking Notification',
    }),
    signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
  });

  if (!response.ok) {
    let reason = `HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { errors?: string[]; message?: string };
      if (Array.isArray(data?.errors) && data.errors.length > 0) {
        reason = data.errors.join('; ');
      } else if (data?.message) {
        reason = data.message;
      }
    } catch {
      // Keep generic HTTP status message
    }
    return {
      status: 'FAILED',
      recipient: params.to,
      provider: 'MAILTRAP_HTTPS',
      error: reason,
    };
  }

  return {
    status: 'SENT',
    recipient: params.to,
    provider: 'MAILTRAP_HTTPS',
  };
}

async function sendViaBrevoHttps(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  apiKey: string;
}): Promise<EmailDeliveryResult> {
  const senderEmail = getSenderEmail();
  const senderName = getSenderName();
  const response = await fetch(BREVO_HTTPS_ENDPOINT, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': params.apiKey,
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      replyTo: { name: senderName, email: senderEmail },
      to: [{ email: params.to }],
      subject: params.subject,
      htmlContent: params.html,
      textContent: params.text,
    }),
    signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
  });

  if (!response.ok) {
    let reason = `HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { message?: string };
      if (data?.message) {
        reason = data.message;
      }
    } catch {
      // Keep generic HTTP status message
    }
    return {
      status: 'FAILED',
      recipient: params.to,
      provider: 'BREVO_HTTPS',
      error: reason,
    };
  }

  return {
    status: 'SENT',
    recipient: params.to,
    provider: 'BREVO_HTTPS',
  };
}

async function sendViaResendHttps(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  apiKey: string;
}): Promise<EmailDeliveryResult> {
  const senderEmail = getSenderEmail();
  const senderName = getSenderName();
  const response = await fetch(RESEND_HTTPS_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: `${senderName} <${senderEmail}>`,
      reply_to: senderEmail,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
    signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
  });

  if (!response.ok) {
    let reason = `HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { message?: string };
      if (data?.message) {
        reason = data.message;
      }
    } catch {
      // Keep generic HTTP status message
    }
    return {
      status: 'FAILED',
      recipient: params.to,
      provider: 'RESEND_HTTPS',
      error: reason,
    };
  }

  return {
    status: 'SENT',
    recipient: params.to,
    provider: 'RESEND_HTTPS',
  };
}

async function sendMail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailDeliveryResult> {
  const recipient = params.to.trim();
  const mailtrapToken = (process.env.MAILTRAP_API_TOKEN || '').trim();
  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();

  if (!mailtrapToken && !brevoKey && !resendKey) {
    return {
      status: 'NOT_CONFIGURED',
      recipient,
      provider: 'NONE',
    };
  }

  try {
    if (mailtrapToken) {
      return await sendViaMailtrapHttps({
        to: recipient,
        subject: params.subject,
        text: params.text,
        html: params.html,
        apiToken: mailtrapToken,
      });
    }
    if (brevoKey) {
      return await sendViaBrevoHttps({
        to: recipient,
        subject: params.subject,
        text: params.text,
        html: params.html,
        apiKey: brevoKey,
      });
    }
    return await sendViaResendHttps({
      to: recipient,
      subject: params.subject,
      text: params.text,
      html: params.html,
      apiKey: resendKey,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'HTTPS email delivery error';
    console.error('[https email delivery error]', message);
    return {
      status: 'FAILED',
      recipient,
      provider: mailtrapToken ? 'MAILTRAP_HTTPS' : brevoKey ? 'BREVO_HTTPS' : 'RESEND_HTTPS',
      error: message,
    };
  }
}

export async function sendWelcomeVerificationEmail(params: {
  to: string;
  customerName: string;
  verificationCode: string;
}): Promise<EmailDeliveryResult> {
  const company = getSenderName();
  const subject = `Verify your ${company} account`;
  const text = [
    `Hello ${params.customerName},`,
    '',
    `Welcome to ${company}.`,
    `Use this verification code inside your customer dashboard to verify your email address:`,
    params.verificationCode,
    '',
    `Official M-Pesa Till Number: ${OFFICIAL_MPESA_TILL}`,
  ].join('\n');

  const html = wrapEmailLayout(
    'Welcome — Verify Your Email',
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Hello <strong>${escapeHtml(params.customerName)}</strong>,</p>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Thank you for registering with ${escapeHtml(company)}. Enter the verification code below in your dashboard to verify your email address:</p>
     <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:16px;text-align:center;margin:0 0 16px;">
       <span style="font-family:monospace;font-size:22px;font-weight:700;letter-spacing:0.08em;color:#065f46;">${escapeHtml(params.verificationCode)}</span>
     </div>
     <p style="margin:0;font-size:13px;color:#475569;">If you did not create this account, please ignore this email.</p>`
  );

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendBookingCreatedEmail(params: {
  to: string;
  customerName: string;
  booking: BookingRecord;
  vehicle: Vehicle;
}): Promise<EmailDeliveryResult> {
  const { booking, vehicle } = params;
  const subject = `Booking Created: ${booking.reference} — Complete M-Pesa Payment`;
  const text = [
    `Hello ${params.customerName},`,
    '',
    `Your reservation ${booking.reference} for ${vehicle.name} has been created.`,
    `Pickup: ${booking.pickupDate} at ${booking.pickupLocation}`,
    `Return: ${booking.returnDate} (${booking.days} days)`,
    `Total Payable: ${formatKes(booking.totalAmountKes)}`,
    '',
    `To complete your booking, pay via Lipa na M-Pesa (Buy Goods and Services) to Till Number ${OFFICIAL_MPESA_TILL}, then submit your M-Pesa transaction code in your dashboard.`,
  ].join('\n');

  const html = wrapEmailLayout(
    `Booking Created: ${booking.reference}`,
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Hello <strong>${escapeHtml(params.customerName)}</strong>,</p>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">We have reserved your request for <strong>${escapeHtml(vehicle.name)}</strong>. Complete payment using our official M-Pesa Till Number below:</p>
     <table style="width:100%;border-collapse:collapse;font-size:13px;margin:0 0 16px;border:1px solid #e2e8f0;">
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Booking Reference</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(booking.reference)}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Rental Dates</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">${escapeHtml(booking.pickupDate)} — ${escapeHtml(booking.returnDate)} (${escapeHtml(booking.days)} days)</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Pickup Location</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">${escapeHtml(booking.pickupLocation)}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Official M-Pesa Till</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(OFFICIAL_MPESA_TILL)}</td></tr>
       <tr><td style="padding:10px 12px;font-weight:700;">Amount Payable</td><td style="padding:10px 12px;font-family:monospace;font-weight:700;color:#047857;text-align:right;">${escapeHtml(formatKes(booking.totalAmountKes))}</td></tr>
     </table>
     <p style="margin:0;font-size:13px;color:#475569;line-height:1.6;">After paying via Buy Goods &amp; Services, return to your customer dashboard and submit the M-Pesa transaction code for administrator verification.</p>`
  );

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendPaymentSubmittedEmail(params: {
  to: string;
  customerName: string;
  booking: BookingRecord;
  payment: PaymentRecord;
}): Promise<EmailDeliveryResult> {
  const { booking, payment } = params;
  const subject = `Payment Received (Pending Verification): ${booking.reference}`;
  const text = [
    `Hello ${params.customerName},`,
    '',
    `We received your M-Pesa transaction code ${payment.mpesaCode} for ${formatKes(payment.amountSubmittedKes)} paid to Till ${OFFICIAL_MPESA_TILL} for booking ${booking.reference}.`,
    `Status: Pending administrator verification.`,
    `You will receive another email once our team verifies the payment and confirms your booking.`,
  ].join('\n');

  const html = wrapEmailLayout(
    'Payment Pending Verification',
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Hello <strong>${escapeHtml(params.customerName)}</strong>,</p>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">We have recorded your M-Pesa payment submission for booking <strong>${escapeHtml(booking.reference)}</strong>. Our team will verify it against our statement shortly.</p>
     <table style="width:100%;border-collapse:collapse;font-size:13px;margin:0 0 16px;border:1px solid #e2e8f0;">
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">M-Pesa Code</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(payment.mpesaCode)}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Amount Submitted</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(formatKes(payment.amountSubmittedKes))}</td></tr>
       <tr><td style="padding:10px 12px;color:#64748b;">Official Till Number</td><td style="padding:10px 12px;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(OFFICIAL_MPESA_TILL)}</td></tr>
     </table>
     <p style="margin:0;font-size:13px;color:#475569;">Once verified, we will email your confirmation and booking receipt.</p>`
  );

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendBookingConfirmedEmail(params: {
  to: string;
  customerName: string;
  booking: BookingRecord;
  payment: PaymentRecord;
  vehicle?: Vehicle;
  verifiedByName: string;
  notes?: string;
}): Promise<EmailDeliveryResult> {
  const { booking, payment, vehicle, verifiedByName, notes } = params;
  const vehicleName = vehicle?.name || 'Reserved Vehicle';
  const subject = `Booking Confirmed & Receipt ${booking.receiptNumber}: ${booking.reference}`;
  const text = [
    `Hello ${params.customerName},`,
    '',
    `Great news! Your M-Pesa payment has been verified and your booking is now CONFIRMED.`,
    '',
    `Receipt Number: ${booking.receiptNumber || '—'}`,
    `Booking Reference: ${booking.reference}`,
    `Vehicle: ${vehicleName}${vehicle?.plateNumber ? ` (${vehicle.plateNumber})` : ''}`,
    `Rental Dates: ${booking.pickupDate} to ${booking.returnDate} (${booking.days} days)`,
    `Pickup Location: ${booking.pickupLocation}`,
    `M-Pesa Code: ${payment.mpesaCode}`,
    `Till Number: ${OFFICIAL_MPESA_TILL}`,
    `Amount Verified: ${formatKes(payment.amountSubmittedKes)}`,
    `Verified By: ${verifiedByName}`,
    notes ? `Notes: ${notes}` : '',
    '',
    `You can also view and print your official receipt anytime inside your customer dashboard.`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = wrapEmailLayout(
    'Booking Confirmed',
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Hello <strong>${escapeHtml(params.customerName)}</strong>,</p>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Your M-Pesa payment has been verified and your reservation is confirmed. Below is your official booking confirmation receipt summary:</p>
     <table style="width:100%;border-collapse:collapse;font-size:13px;margin:0 0 16px;border:1px solid #e2e8f0;">
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Receipt Number</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(booking.receiptNumber || '—')}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Booking Reference</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(booking.reference)}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Vehicle</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">${escapeHtml(vehicleName)}${vehicle?.plateNumber ? ` (${escapeHtml(vehicle.plateNumber)})` : ''}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Rental Dates</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">${escapeHtml(booking.pickupDate)} — ${escapeHtml(booking.returnDate)}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">Pickup Location</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">${escapeHtml(booking.pickupLocation)}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;">M-Pesa Code / Till</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;text-align:right;">${escapeHtml(payment.mpesaCode)} · Till ${escapeHtml(OFFICIAL_MPESA_TILL)}</td></tr>
       <tr><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:700;">Amount Verified</td><td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#047857;text-align:right;">${escapeHtml(formatKes(payment.amountSubmittedKes))}</td></tr>
       <tr><td style="padding:10px 12px;color:#64748b;">Verified By</td><td style="padding:10px 12px;text-align:right;">${escapeHtml(verifiedByName)}</td></tr>
     </table>
     ${notes ? `<p style="margin:0 0 12px;font-size:13px;color:#334155;"><strong>Note:</strong> ${escapeHtml(notes)}</p>` : ''}
     <p style="margin:0;font-size:13px;color:#475569;">Sign in to your dashboard anytime to print your full receipt.</p>`
  );

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendPaymentRejectedEmail(params: {
  to: string;
  customerName: string;
  booking: BookingRecord;
  payment: PaymentRecord;
  reason: string;
}): Promise<EmailDeliveryResult> {
  const { booking, payment, reason } = params;
  const subject = `Action Required — Payment Rejected: ${booking.reference}`;
  const text = [
    `Hello ${params.customerName},`,
    '',
    `Your M-Pesa transaction code ${payment.mpesaCode} for booking ${booking.reference} could not be verified.`,
    `Reason: ${reason}`,
    '',
    `Please sign in to your dashboard and submit the corrected M-Pesa payment details paid to Till Number ${OFFICIAL_MPESA_TILL}.`,
  ].join('\n');

  const html = wrapEmailLayout(
    'Payment Could Not Be Verified',
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Hello <strong>${escapeHtml(params.customerName)}</strong>,</p>
     <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Your M-Pesa submission (<strong>${escapeHtml(payment.mpesaCode)}</strong>) for booking <strong>${escapeHtml(booking.reference)}</strong> was rejected during verification.</p>
     <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:14px 16px;margin:0 0 16px;font-size:13px;color:#991b1b;">
       <strong>Reason:</strong> ${escapeHtml(reason)}
     </div>
     <p style="margin:0;font-size:13px;color:#475569;line-height:1.6;">Please review your M-Pesa confirmation message and submit the corrected code for official Till Number <strong>${escapeHtml(OFFICIAL_MPESA_TILL)}</strong> from your dashboard.</p>`
  );

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendBookingCompletedEmail(params: {
  to: string;
  customerName: string;
  booking: BookingRecord;
  vehicle?: Vehicle;
}): Promise<EmailDeliveryResult> {
  const company = getSenderName();
  const subject = `Rental Completed — Thank You (${params.booking.reference})`;
  const vehicleName = params.vehicle?.name || 'your rental vehicle';
  const text = [
    `Hello ${params.customerName},`,
    '',
    `Thank you for returning ${vehicleName}. Your booking ${params.booking.reference} is now marked completed.`,
    `We look forward to serving you again at ${company}.`,
  ].join('\n');

  const html = wrapEmailLayout(
    'Booking Completed',
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Hello <strong>${escapeHtml(params.customerName)}</strong>,</p>
     <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Thank you for returning <strong>${escapeHtml(vehicleName)}</strong>. Your reservation (<strong>${escapeHtml(params.booking.reference)}</strong>) is now completed.</p>
     <p style="margin:0;font-size:13px;color:#475569;">We appreciate your business and look forward to driving with you again.</p>`
  );

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  resetToken: string;
}): Promise<EmailDeliveryResult> {
  const company = getSenderName();
  const subject = `Password Reset Request — ${company}`;
  const text = [
    `A password reset was requested for your ${company} account.`,
    `Use this one-time token (valid for 30 minutes):`,
    params.resetToken,
    '',
    `If you did not request a password reset, you can safely ignore this email.`,
  ].join('\n');

  const html = wrapEmailLayout(
    'Password Reset Token',
    `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;">Use the one-time reset token below within <strong>30 minutes</strong> to choose a new password:</p>
     <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px;word-break:break-all;font-family:monospace;font-size:13px;color:#0f172a;margin:0 0 16px;">${escapeHtml(params.resetToken)}</div>
     <p style="margin:0;font-size:13px;color:#475569;">If you did not request this reset, ignore this message and your password will stay unchanged.</p>`
  );

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendTestEmail(to: string): Promise<EmailDeliveryResult> {
  const company = getSenderName();
  const provider = getEmailProvider();
  const subject = `${company} — HTTPS Email Test`;
  const text = `This is a test email from ${company} sent over HTTPS (${provider}) as ${getSenderEmail()}. Customer email notifications are working properly.`;
  const html = wrapEmailLayout(
    'Email Notifications Active',
    `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Your ${escapeHtml(company)} server is sending emails over <strong>HTTPS</strong> as <strong>${escapeHtml(getSenderEmail())}</strong> and can deliver booking and payment notifications to customers.</p>`
  );
  return sendMail({ to, subject, text, html });
}
