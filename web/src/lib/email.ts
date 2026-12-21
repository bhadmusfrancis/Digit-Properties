import { Resend } from 'resend';
import { getEmailTemplate } from '@/lib/email-templates';
import { listingEmailVars, listingLinkParagraph } from '@/lib/listing-email-link';
import { siteOrigin } from '@/lib/site-metadata';

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'contact@digitproperties.com';
/** If set, contact form submissions go here (e.g. your Gmail). Use when Cloudflare doesn't forward same-domain mail. */
const CONTACT_FORM_TO = process.env.CONTACT_FORM_TO || ADMIN_EMAIL;
/** Use RESEND_FROM_OVERRIDE to send from Resend's test address until your domain is verified. Example: Digit Properties <onboarding@resend.dev> */
const FROM_EMAIL =
  process.env.RESEND_FROM_OVERRIDE ||
  process.env.FROM_EMAIL ||
  'Digit Properties <noreply@digitproperties.com>';
const APP_URL = siteOrigin();
const APP_NAME = 'Digit Properties';

function applyTemplate(template: string, vars: Record<string, string>): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), v ?? '');
  }
  return out;
}

function canSend(): boolean {
  return !!resend;
}

/** Send email via Resend. No-op if RESEND_API_KEY is not set. */
async function sendEmail(options: {
  to: string | string[];
  subject: string;
  html: string;
  from?: string;
}) {
  if (!resend) {
    console.warn('[email] RESEND_API_KEY not set, skipping send:', options.subject);
    return { ok: true, id: null };
  }
  try {
    const { data, error } = await resend.emails.send({
      from: options.from || FROM_EMAIL,
      to: Array.isArray(options.to) ? options.to : [options.to],
      subject: options.subject,
      html: options.html,
    });
    if (error) {
      const errMsg = typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message)
        : JSON.stringify(error);
      console.error('[email] Resend error:', errMsg, error);
      return { ok: false, error };
    }
    return { ok: true, id: data?.id };
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    console.error('[email] Send failed:', errMsg, e);
    return { ok: false, error: e };
  }
}

// ---- Templates ----

function wrapBody(title: string, body: string): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
  <h1 style="color: #0d9488; font-size: 1.5rem;">${APP_NAME}</h1>
  <h2 style="font-size: 1.125rem; margin-top: 24px;">${title}</h2>
  <div style="margin-top: 16px; line-height: 1.6;">${body}</div>
  <p style="margin-top: 32px; font-size: 0.875rem; color: #6b7280;">
    &mdash; ${APP_NAME} Team<br />
    <a href="${APP_URL}" style="color: #0d9488;">${APP_URL}</a>
  </p>
</body>
</html>`;
}

export async function sendWelcomeEmail(to: string, name: string): Promise<{ ok: boolean }> {
  const vars = { name: name || 'there', appName: APP_NAME, appUrl: APP_URL };
  const t = await getEmailTemplate('welcome');
  const subject = t?.subject ? applyTemplate(t.subject, vars) : `Welcome to ${APP_NAME}`;
  const body = t?.body ? applyTemplate(t.body, vars) : `
    <p>Hi ${vars.name},</p>
    <p>Welcome to ${APP_NAME}! Your account has been created.</p>
    <p>You can now browse properties, save alerts, claim listings, and more.</p>
    <p><a href="${APP_URL}" style="color: #0d9488; text-decoration: underline;">Go to ${APP_NAME}</a></p>`;
  const result = await sendEmail({ to, subject, html: wrapBody('Welcome!', body) });
  if (!result.ok) console.error('[email] sendWelcomeEmail failed for', to, result.error);
  return { ok: result.ok };
}

/** Send phone verification link by email (when SMS/WhatsApp provider not used). User opens link on phone to verify. */
export async function sendPhoneVerificationEmail(
  to: string,
  name: string,
  verifyUrl: string
): Promise<{ ok: boolean }> {
  const body = `
    <p>Hi ${name || 'there'},</p>
    <p>Click the link below to verify your phone number for ${APP_NAME}. Open this link on your phone, or copy the link and paste it into WhatsApp to open on your phone.</p>
    <p><a href="${verifyUrl}" style="color: #0d9488; font-weight: 600; text-decoration: underline;">Verify my phone</a></p>
    <p>This link expires in 10 minutes. If you didn't request this, you can ignore this email.</p>`;
  const result = await sendEmail({
    to,
    subject: `Verify your phone – ${APP_NAME}`,
    html: wrapBody('Verify your phone', body),
  });
  if (!result.ok) console.error('[email] sendPhoneVerificationEmail failed for', to, result.error);
  return { ok: result.ok };
}

/** Send verification link for new signups (credentials only). */
export async function sendVerificationEmail(to: string, name: string, verifyUrl: string): Promise<{ ok: boolean }> {
  const vars = { name: name || 'there', appName: APP_NAME, appUrl: APP_URL, verifyUrl };
  const t = await getEmailTemplate('email_verification');
  const subject = t?.subject ? applyTemplate(t.subject, vars) : `Verify your email – ${APP_NAME}`;
  const body = t?.body ? applyTemplate(t.body, vars) : `
    <p>Hi ${vars.name},</p>
    <p>Please verify your email address to activate your ${APP_NAME} account.</p>
    <p><a href="${verifyUrl}" style="color: #0d9488; font-weight: 600; text-decoration: underline;">Verify my email</a></p>
    <p>This link expires in 24 hours. If you didn't create an account, you can ignore this email.</p>`;
  const result = await sendEmail({ to, subject, html: wrapBody('Verify your email', body) });
  if (!result.ok) console.error('[email] sendVerificationEmail failed for', to, result.error);
  return { ok: result.ok };
}

/** Send password reset link. */
export async function sendPasswordResetEmail(to: string, name: string, resetUrl: string): Promise<{ ok: boolean }> {
  const vars = { name: name || 'there', appName: APP_NAME, appUrl: APP_URL, resetUrl };
  const t = await getEmailTemplate('password_reset');
  const subject = t?.subject ? applyTemplate(t.subject, vars) : `Reset your password – ${APP_NAME}`;
  const body = t?.body ? applyTemplate(t.body, vars) : `
    <p>Hi ${vars.name},</p>
    <p>You requested a password reset. Click the link below to set a new password.</p>
    <p><a href="${resetUrl}" style="color: #0d9488; font-weight: 600; text-decoration: underline;">Reset my password</a></p>
    <p>This link expires in 1 hour. If you didn't request this, you can ignore this email.</p>`;
  const result = await sendEmail({ to, subject, html: wrapBody('Reset your password', body) });
  if (!result.ok) console.error('[email] sendPasswordResetEmail failed for', to, result.error);
  return { ok: result.ok };
}

/** Tell a passwordless (OAuth) account holder to use social sign-in instead of a reset link. */
export async function sendOAuthAccountEmail(to: string, name: string): Promise<{ ok: boolean }> {
  const subject = `Sign in to ${APP_NAME} with your social account`;
  const body = `
    <p>Hi ${name || 'there'},</p>
    <p>You requested a password reset for your ${APP_NAME} account — but this account was created with social sign-in (Google/Facebook) and has no password to reset.</p>
    <p>Sign in with the same social account you used originally and you'll land straight in your dashboard.</p>
    <p><a href="${APP_URL}/auth/signin" style="color: #0d9488; font-weight: 600; text-decoration: underline;">Go to sign in</a></p>
    <p>If you'd like to add a password anyway, sign in first, then contact support and we'll help you set one.</p>
    <p>If you didn't request this, you can ignore this email.</p>`;
  const result = await sendEmail({ to, subject, html: wrapBody('Social sign-in', body) });
  if (!result.ok) console.error('[email] sendOAuthAccountEmail failed for', to, result.error);
  return { ok: result.ok };
}

export async function sendAdminNewUser(name: string, email: string): Promise<{ ok: boolean }> {
  const vars = { name, email, appName: APP_NAME, appUrl: APP_URL };
  const t = await getEmailTemplate('new_user_admin');
  const subject = t?.subject ? applyTemplate(t.subject, vars) : `[${APP_NAME}] New user: ${name}`;
  const body = t?.body ? applyTemplate(t.body, vars) : `
    <p>A new user has registered:</p>
    <ul><li><strong>Name:</strong> ${name}</li><li><strong>Email:</strong> ${email}</li></ul>
    <p><a href="${APP_URL}/admin" style="color: #0d9488;">View in admin</a></p>`;
  const result = await sendEmail({ to: ADMIN_EMAIL, subject, html: wrapBody('New User Registration', body) });
  if (!result.ok) console.error('[email] sendAdminNewUser failed to', ADMIN_EMAIL, result.error);
  return { ok: result.ok };
}

export async function sendAdminNewClaim(
  listingTitle: string,
  listingId: string,
  claimantName: string,
  claimantEmail: string,
  claimId: string,
  listingSlug?: string | null
): Promise<{ ok: boolean }> {
  const link = listingEmailVars({ id: listingId, slug: listingSlug, title: listingTitle });
  const vars = { ...link, claimantName, claimantEmail, claimId, appName: APP_NAME, appUrl: APP_URL };
  const t = await getEmailTemplate('new_claim_admin');
  const subject = t?.subject ? applyTemplate(t.subject, vars) : `[${APP_NAME}] New claim: ${link.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>A new listing claim has been submitted:</p>
    <ul><li><strong>Listing:</strong> ${link.listingTitle}</li><li><strong>Claimant:</strong> ${claimantName} (${claimantEmail})</li></ul>
    ${listingLinkParagraph(link.listingUrl)}
    <p><a href="${APP_URL}/dashboard/claims" style="color: #0d9488;">Review claim</a></p>`;
  const result = await sendEmail({ to: ADMIN_EMAIL, subject, html: wrapBody('New Listing Claim', body) });
  return { ok: result.ok };
}

export async function sendClaimApproved(
  to: string,
  listingTitle: string,
  listingId: string,
  listingSlug?: string | null
): Promise<{ ok: boolean }> {
  const link = listingEmailVars({ id: listingId, slug: listingSlug, title: listingTitle });
  const vars = { ...link, appName: APP_NAME, appUrl: APP_URL };
  const t = await getEmailTemplate('claim_approved');
  const subject = t?.subject ? applyTemplate(t.subject, vars) : `[${APP_NAME}] Claim approved: ${link.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Good news! Your claim for <strong>${link.listingTitle}</strong> has been approved.</p>
    <p>You now own this listing and can manage it from your dashboard.</p>
    <p><strong>24-hour edit window:</strong> You can update this listing&apos;s details for 24 hours after your claim is approved. After that, only admins can edit it.</p>
    ${listingLinkParagraph(link.listingUrl, { editUrl: link.listingEditUrl })}`;
  const result = await sendEmail({ to, subject, html: wrapBody('Claim Approved', body) });
  return { ok: result.ok };
}

export async function sendClaimRejected(
  to: string,
  listingTitle: string,
  listingId: string,
  reason?: string,
  listingSlug?: string | null
): Promise<{ ok: boolean }> {
  const link = listingEmailVars({ id: listingId, slug: listingSlug, title: listingTitle });
  const vars = { ...link, reason: reason ? `Reason: ${reason}` : '', appName: APP_NAME, appUrl: APP_URL };
  const t = await getEmailTemplate('claim_rejected');
  const subject = t?.subject ? applyTemplate(t.subject, vars) : `[${APP_NAME}] Claim update: ${link.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Your claim for <strong>${link.listingTitle}</strong> was not approved.</p>
    ${vars.reason ? `<p>${vars.reason}</p>` : ''}
    <p>If you have questions, please use the contact form on our website.</p>
    ${listingLinkParagraph(link.listingUrl)}`;
  const result = await sendEmail({ to, subject, html: wrapBody('Claim Not Approved', body) });
  return { ok: result.ok };
}

export async function sendAdminNewListing(
  listingTitle: string,
  listingId: string,
  createdByName: string,
  listingType: string,
  price: number,
  listingSlug?: string | null
): Promise<{ ok: boolean }> {
  const priceStr = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(price);
  const link = listingEmailVars({ id: listingId, slug: listingSlug, title: listingTitle });
  const vars = { ...link, createdByName, listingType, price: priceStr, appName: APP_NAME, appUrl: APP_URL };
  const t = await getEmailTemplate('new_listing_admin');
  const subject = t?.subject ? applyTemplate(t.subject, vars) : `[${APP_NAME}] New listing: ${link.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>A new listing has been published:</p>
    <ul><li><strong>Title:</strong> ${link.listingTitle}</li><li><strong>Type:</strong> ${listingType}</li><li><strong>Price:</strong> ${priceStr}</li><li><strong>By:</strong> ${createdByName}</li></ul>
    ${listingLinkParagraph(link.listingUrl)}`;
  const result = await sendEmail({ to: ADMIN_EMAIL, subject, html: wrapBody('New Listing Published', body) });
  return { ok: result.ok };
}

export async function sendAdminListingPendingApproval(input: {
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  createdByName: string;
  listingType: string;
  price: number;
  reasons: string[];
  isEdit?: boolean;
}): Promise<{ ok: boolean }> {
  const priceStr = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(input.price);
  const reasonsHtml =
    input.reasons.length > 0
      ? `<ul>${input.reasons.map((r) => `<li>${r}</li>`).join('')}</ul>`
      : '<p><em>General moderation policy — review before publishing.</em></p>';
  const actionLabel = input.isEdit ? 'updated and needs re-approval' : 'submitted and needs approval';
  const link = listingEmailVars({
    id: input.listingId,
    slug: input.listingSlug,
    title: input.listingTitle,
  });
  const vars = {
    ...link,
    createdByName: input.createdByName,
    listingType: input.listingType,
    price: priceStr,
    reasonsList: input.reasons.join('; ') || 'Moderation review',
    appName: APP_NAME,
    appUrl: APP_URL,
  };
  const t = await getEmailTemplate('listing_pending_approval_admin');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Listing pending approval: ${link.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `<p>A listing has been ${actionLabel}:</p>
    <ul>
      <li><strong>Title:</strong> ${link.listingTitle}</li>
      <li><strong>Type:</strong> ${input.listingType}</li>
      <li><strong>Price:</strong> ${priceStr}</li>
      <li><strong>By:</strong> ${input.createdByName}</li>
    </ul>
    <p><strong>Flagged checks:</strong></p>
    ${reasonsHtml}
    <p><a href="${APP_URL}/admin/listings" style="color: #0d9488;">Review in admin</a></p>
    ${listingLinkParagraph(link.listingUrl, { viewLabel: 'Preview listing' })}`;
  const result = await sendEmail({
    to: ADMIN_EMAIL,
    subject,
    html: wrapBody('Listing Pending Approval', body),
  });
  if (!result.ok) console.error('[email] sendAdminListingPendingApproval failed to', ADMIN_EMAIL, result.error);
  return { ok: result.ok };
}

export async function sendAlertMatchEmail(
  to: string,
  alertName: string,
  listings: Array<{ _id: string; slug?: string | null; title: string; price: number; listingType: string; rentPeriod?: string }>,
  baseUrl: string
): Promise<{ ok: boolean }> {
  const items = listings
    .slice(0, 5)
    .map((l) => {
      const href = `${baseUrl}${listingEmailVars({ id: l._id, slug: l.slug, title: l.title }).listingPath}`;
      return `<li><a href="${href}" style="color: #0d9488;">${l.title}</a> &ndash; ${new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(l.price)}${l.listingType === 'rent' && l.rentPeriod ? ` / ${l.rentPeriod}` : ''}</li>`;
    })
    .join('');
  const more = listings.length > 5 ? `<p>...and ${listings.length - 5} more.</p>` : '';
  const body = `
    <p>Your alert <strong>${alertName}</strong> has new matches:</p>
    <ul>${items}</ul>
    ${more}
    <p><a href="${baseUrl}/listings" style="color: #0d9488;">Browse all listings</a></p>`;
  const result = await sendEmail({
    to,
    subject: `[${APP_NAME}] New listings matching "${alertName}"`,
    html: wrapBody('Alert: New Listings', body),
  });
  return { ok: result.ok };
}

export async function sendVerificationApproved(
  to: string,
  name: string,
  verificationType: string
): Promise<{ ok: boolean }> {
  const vars = { name: name || 'there', verificationType, appName: APP_NAME, appUrl: APP_URL };
  const body = `
    <p>Hi ${vars.name},</p>
    <p>Your verification request for <strong>${verificationType}</strong> has been approved.</p>
    <p>You now have access to the benefits of your verified status on ${APP_NAME}.</p>
    <p><a href="${APP_URL}/dashboard" style="color: #0d9488;">Go to dashboard</a></p>`;
  const result = await sendEmail({
    to,
    subject: `[${APP_NAME}] Verification approved: ${verificationType}`,
    html: wrapBody('Verification Approved', body),
  });
  if (!result.ok) console.error('[email] sendVerificationApproved failed for', to, result.error);
  return { ok: result.ok };
}

export async function sendVerificationRejected(
  to: string,
  name: string,
  verificationType: string,
  reason?: string
): Promise<{ ok: boolean }> {
  const reasonBlock = reason ? `<p><strong>Reason:</strong> ${reason}</p>` : '';
  const body = `
    <p>Hi ${name || 'there'},</p>
    <p>Your verification request for <strong>${verificationType}</strong> was not approved.</p>
    ${reasonBlock}
    <p>You may re-apply after 30 days with updated documents.</p>
    <p><a href="${APP_URL}/dashboard/profile" style="color: #0d9488;">View verification</a></p>`;
  const result = await sendEmail({
    to,
    subject: `[${APP_NAME}] Verification update: ${verificationType}`,
    html: wrapBody('Verification Not Approved', body),
  });
  if (!result.ok) console.error('[email] sendVerificationRejected failed for', to, result.error);
  return { ok: result.ok };
}

export async function sendAdminNewVerificationRequest(
  userName: string,
  userEmail: string,
  requestType: string,
  requestId: string
): Promise<{ ok: boolean }> {
  const vars = { userName, userEmail, requestType, requestId, appName: APP_NAME, appUrl: APP_URL };
  const body = `
    <p>A new verification request has been submitted:</p>
    <ul>
      <li><strong>User:</strong> ${userName} (${userEmail})</li>
      <li><strong>Type:</strong> ${requestType}</li>
    </ul>
    <p><a href="${APP_URL}/admin/verification" style="color: #0d9488;">Review verification requests</a></p>`;
  const result = await sendEmail({
    to: ADMIN_EMAIL,
    subject: `[${APP_NAME}] New verification request: ${requestType}`,
    html: wrapBody('New Verification Request', body),
  });
  if (!result.ok) console.error('[email] sendAdminNewVerificationRequest failed to', ADMIN_EMAIL, result.error);
  return { ok: result.ok };
}

export async function sendContactFormEmail(
  fromEmail: string,
  fromName: string,
  subject: string,
  message: string
): Promise<{ ok: boolean }> {
  const vars = { fromName, fromEmail, subject, message: message.replace(/\n/g, '<br />'), appName: APP_NAME };
  const t = await getEmailTemplate('contact_form');
  const emailSubject = t?.subject ? applyTemplate(t.subject, { ...vars, subject }) : `[${APP_NAME} Contact] ${subject}`;
  const body = t?.body ? applyTemplate(t.body, vars) : `
    <p><strong>From:</strong> ${fromName} &lt;${fromEmail}&gt;</p>
    <p><strong>Subject:</strong> ${subject}</p>
    <hr />
    <p>${vars.message}</p>`;
  const result = await sendEmail({ to: CONTACT_FORM_TO, subject: emailSubject, html: wrapBody('Contact form submission', body) });
  return { ok: result.ok };
}

export async function sendListingMessageEmail(params: {
  to: string;
  recipientName: string;
  senderName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  preview: string;
  conversationId: string;
}): Promise<{ ok: boolean }> {
  const link = listingEmailVars({
    id: params.listingId,
    slug: params.listingSlug,
    title: params.listingTitle,
  });
  const inboxUrl = `${APP_URL}/dashboard/messages/${params.conversationId}`;
  const preview = params.preview.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = `
    <p>Hi ${params.recipientName || 'there'},</p>
    <p><strong>${params.senderName || 'A user'}</strong> sent you a message about <strong>${link.listingTitle}</strong>.</p>
    <blockquote style="margin: 16px 0; padding: 12px 16px; background: #f3f4f6; border-left: 3px solid #0d9488;">
      ${preview}
    </blockquote>
    <p><a href="${inboxUrl}" style="color: #0d9488;">Open conversation</a></p>
    ${listingLinkParagraph(link.listingUrl, { viewLabel: 'View listing' })}`;
  const result = await sendEmail({
    to: params.to,
    subject: `[${APP_NAME}] New message about ${params.listingTitle}`,
    html: wrapBody('New listing message', body),
  });
  return { ok: result.ok };
}

export async function sendProfessionalOfferNewEmail(params: {
  to: string;
  recipientName: string;
  buyerName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(params.offerAmount);
  const link = listingEmailVars({
    id: params.listingId,
    slug: params.listingSlug,
    title: params.listingTitle,
  });
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    buyerName: params.buyerName || 'Buyer',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('professional_offer_new');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] New professional offer on ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>You received a new professional offer from <strong>${vars.buyerName}</strong>.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Offer Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl, { viewLabel: 'Review offer on listing' })}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('New Professional Offer', body) });
  return { ok: result.ok };
}

export async function sendProfessionalOfferCounterEmail(params: {
  to: string;
  recipientName: string;
  actorName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    actorName: params.actorName || 'Counterparty',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('professional_offer_counter');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Counter-offer update on ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>${vars.actorName} has submitted a counter-offer.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Latest Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl, { viewLabel: 'Respond to offer on listing' })}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Counter-offer Update', body) });
  return { ok: result.ok };
}

export async function sendProfessionalOfferAcceptedEmail(params: {
  to: string;
  recipientName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('professional_offer_accepted');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Offer accepted for ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>Your professional offer has been <strong>accepted</strong>.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Accepted Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl)}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Offer Accepted', body) });
  return { ok: result.ok };
}

export async function sendProfessionalOfferDeclinedEmail(params: {
  to: string;
  recipientName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('professional_offer_declined');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Offer update for ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>Your professional offer was declined by the seller.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Last Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl)}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Offer Declined', body) });
  return { ok: result.ok };
}

export async function sendProfessionalOfferWithdrawnEmail(params: {
  to: string;
  recipientName: string;
  buyerName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    buyerName: params.buyerName || 'Buyer',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('professional_offer_withdrawn');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Offer withdrawn for ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>${vars.buyerName} has withdrawn their professional offer.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Withdrawn Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl)}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Offer Withdrawn', body) });
  return { ok: result.ok };
}

function formatOfferAmountNgn(amount: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount);
}

function offerListingEmailVars(params: {
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
}) {
  return listingEmailVars({
    id: params.listingId,
    slug: params.listingSlug,
    title: params.listingTitle,
  });
}

export async function sendSimpleOfferNewEmail(params: {
  to: string;
  recipientName: string;
  buyerName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = formatOfferAmountNgn(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    buyerName: params.buyerName || 'Buyer',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('send_offer_new');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] New offer on ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>You received a new offer from <strong>${vars.buyerName}</strong>.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Offer Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl, { viewLabel: 'Review offer on listing' })}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('New Offer', body) });
  return { ok: result.ok };
}

export async function sendSimpleOfferCounterEmail(params: {
  to: string;
  recipientName: string;
  actorName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = formatOfferAmountNgn(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    actorName: params.actorName || 'Counterparty',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('send_offer_counter');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Counter-offer on ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>${vars.actorName} sent a counter-offer on your listing.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Latest Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl, { viewLabel: 'Respond to offer on listing' })}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Counter-offer', body) });
  return { ok: result.ok };
}

export async function sendSimpleOfferAcceptedEmail(params: {
  to: string;
  recipientName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = formatOfferAmountNgn(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('send_offer_accepted');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Your offer was accepted — ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>Your offer has been <strong>accepted</strong>.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Accepted Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl)}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Offer Accepted', body) });
  return { ok: result.ok };
}

export async function sendSimpleOfferDeclinedEmail(params: {
  to: string;
  recipientName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = formatOfferAmountNgn(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('send_offer_declined');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Offer declined — ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>Your offer was declined by the seller.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Last Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl)}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Offer Declined', body) });
  return { ok: result.ok };
}

export async function sendSimpleOfferWithdrawnEmail(params: {
  to: string;
  recipientName: string;
  buyerName: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
  offerAmount: number;
}): Promise<{ ok: boolean }> {
  const offerAmountFormatted = formatOfferAmountNgn(params.offerAmount);
  const link = offerListingEmailVars(params);
  const vars = {
    appName: APP_NAME,
    appUrl: APP_URL,
    recipientName: params.recipientName || 'there',
    buyerName: params.buyerName || 'Buyer',
    ...link,
    offerAmount: offerAmountFormatted,
  };
  const t = await getEmailTemplate('send_offer_withdrawn');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Offer withdrawn — ${params.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.recipientName},</p>
    <p>${vars.buyerName} withdrew their offer.</p>
    <ul>
      <li><strong>Listing:</strong> ${vars.listingTitle}</li>
      <li><strong>Withdrawn Amount:</strong> ${vars.offerAmount}</li>
    </ul>
    ${listingLinkParagraph(vars.listingUrl)}`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Offer Withdrawn', body) });
  return { ok: result.ok };
}

function formatNgn(amount: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Notify user of an Ad credit wallet credit or debit. */
export async function sendWalletActivityEmail(params: {
  to: string;
  name: string;
  direction: 'credit' | 'debit';
  amount: number;
  balanceAfter: number;
  reasonLabel: string;
  description?: string;
  listingUrl?: string;
}): Promise<{ ok: boolean }> {
  const isCredit = params.direction === 'credit';
  const amountStr = formatNgn(params.amount);
  const balanceStr = formatNgn(params.balanceAfter);
  const walletUrl = `${APP_URL}/dashboard/payments`;
  const noteBlock = params.description
    ? `<p><strong>Note:</strong> ${params.description}</p>`
    : '';
  const listingBlock = params.listingUrl ? listingLinkParagraph(params.listingUrl) : '';
  const vars = {
    name: params.name || 'there',
    amount: amountStr,
    balance: balanceStr,
    reasonLabel: params.reasonLabel,
    description: params.description || '',
    listingUrl: params.listingUrl || '',
    direction: isCredit ? 'credited' : 'debited',
    directionTitle: isCredit ? 'Ad credit added' : 'Ad credit spent',
    appName: APP_NAME,
    appUrl: APP_URL,
    walletUrl,
  };
  const templateKey = isCredit ? 'wallet_credit' : 'wallet_debit';
  const t = await getEmailTemplate(templateKey);
  const defaultSubject = isCredit
    ? `${amountStr} added to your Ad credit wallet – ${APP_NAME}`
    : `${amountStr} spent from your Ad credit wallet – ${APP_NAME}`;
  const subject = t?.subject ? applyTemplate(t.subject, vars) : defaultSubject;
  const defaultBody = isCredit
    ? `
    <p>Hi ${vars.name},</p>
    <p>Your Ad credit wallet has been <strong>credited</strong>.</p>
    <ul>
      <li><strong>Amount:</strong> ${vars.amount}</li>
      <li><strong>Source:</strong> ${vars.reasonLabel}</li>
      <li><strong>New balance:</strong> ${vars.balance}</li>
    </ul>
    ${noteBlock}
    ${listingBlock}
    <p><a href="${walletUrl}" style="color: #0d9488; font-weight: 600; text-decoration: underline;">View your wallet</a></p>`
    : `
    <p>Hi ${vars.name},</p>
    <p>Your Ad credit wallet has been <strong>debited</strong>.</p>
    <ul>
      <li><strong>Amount:</strong> ${vars.amount}</li>
      <li><strong>For:</strong> ${vars.reasonLabel}</li>
      <li><strong>Remaining balance:</strong> ${vars.balance}</li>
    </ul>
    ${noteBlock}
    ${listingBlock}
    <p><a href="${walletUrl}" style="color: #0d9488; font-weight: 600; text-decoration: underline;">View your wallet</a></p>`;
  const body = t?.body ? applyTemplate(t.body, vars) : defaultBody;
  const result = await sendEmail({
    to: params.to,
    subject,
    html: wrapBody(vars.directionTitle, body),
  });
  if (!result.ok) console.error('[email] sendWalletActivityEmail failed for', params.to, result.error);
  return { ok: result.ok };
}

/** Email receipt for a successful Paystack / Flutterwave payment. */
export async function sendPaymentActivityEmail(params: {
  to: string;
  name: string;
  amount: number;
  purposeLabel: string;
  gatewayLabel: string;
  reference?: string;
  listingUrl?: string;
}): Promise<{ ok: boolean }> {
  const amountStr = formatNgn(params.amount);
  const refLine = params.reference
    ? `<li><strong>Reference:</strong> ${params.reference}</li>`
    : '';
  const listingBlock = params.listingUrl ? listingLinkParagraph(params.listingUrl) : '';
  const vars = {
    name: params.name || 'there',
    amount: amountStr,
    purposeLabel: params.purposeLabel,
    gatewayLabel: params.gatewayLabel,
    reference: params.reference || '',
    listingUrl: params.listingUrl || '',
    appName: APP_NAME,
    appUrl: APP_URL,
    paymentsUrl: `${APP_URL}/dashboard/payments`,
  };
  const t = await getEmailTemplate('payment_activity');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `Payment confirmed: ${amountStr} – ${APP_NAME}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.name},</p>
    <p>We received your payment.</p>
    <ul>
      <li><strong>Amount:</strong> ${vars.amount}</li>
      <li><strong>Purpose:</strong> ${vars.purposeLabel}</li>
      <li><strong>Method:</strong> ${vars.gatewayLabel}</li>
      ${refLine}
    </ul>
    ${listingBlock}
    <p><a href="${vars.paymentsUrl}" style="color: #0d9488; font-weight: 600; text-decoration: underline;">View payment history</a></p>`;
  const result = await sendEmail({ to: params.to, subject, html: wrapBody('Payment confirmed', body) });
  if (!result.ok) console.error('[email] sendPaymentActivityEmail failed for', params.to, result.error);
  return { ok: result.ok };
}

/** Notify a user that a listing they WhatsApp'd to the intake number is live on their account. */
export async function sendChatUploadListingEmail(params: {
  to: string;
  name: string;
  listingTitle: string;
  listingId: string;
  listingSlug?: string | null;
}): Promise<{ ok: boolean }> {
  const link = listingEmailVars({
    id: params.listingId,
    slug: params.listingSlug,
    title: params.listingTitle,
  });
  const vars = {
    name: params.name || 'there',
    appName: APP_NAME,
    appUrl: APP_URL,
    ...link,
  };
  const t = await getEmailTemplate('chat_upload_listing');
  const subject = t?.subject
    ? applyTemplate(t.subject, vars)
    : `[${APP_NAME}] Your WhatsApp listing is live: ${link.listingTitle}`;
  const body = t?.body
    ? applyTemplate(t.body, vars)
    : `
    <p>Hi ${vars.name},</p>
    <p>Your listing <strong>${link.listingTitle}</strong> was received on WhatsApp and published to your ${APP_NAME} account.</p>
    ${listingLinkParagraph(link.listingUrl, { editUrl: link.listingEditUrl })}`;
  const result = await sendEmail({
    to: params.to,
    subject,
    html: wrapBody('Listing published from WhatsApp', body),
  });
  if (!result.ok) console.error('[email] sendChatUploadListingEmail failed for', params.to, result.error);
  return { ok: result.ok };
}

/** Send a single test email to ADMIN_EMAIL. Returns detailed result for admin diagnostics. */
export async function sendTestEmail(): Promise<{
  ok: boolean;
  message: string;
  id?: string;
  errorDetail?: string;
}> {
  if (!resend) {
    return { ok: false, message: 'RESEND_API_KEY is not set.', errorDetail: 'Add RESEND_API_KEY to .env.local and restart the server.' };
  }
  const to = ADMIN_EMAIL;
  const from = FROM_EMAIL;
  const subject = `[${APP_NAME}] Test email`;
  const html = wrapBody('Test email', `<p>This is a test from ${APP_NAME}. If you received this, Resend is working.</p><p>From: <code>${from}</code></p>`);
  try {
    const { data, error } = await resend.emails.send({ from, to: [to], subject, html });
    if (error) {
      const errMsg = typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message)
        : JSON.stringify(error);
      return { ok: false, message: 'Resend returned an error.', errorDetail: errMsg };
    }
    return { ok: true, message: `Test email sent to ${to}.`, id: data?.id };
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    return { ok: false, message: 'Send failed.', errorDetail: errMsg };
  }
}

export { canSend, ADMIN_EMAIL, FROM_EMAIL };
