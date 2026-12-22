// Confirmation emails through Resend. Each one is sent once per order, even if Stripe repeats itself.
import { BUSINESS, SERVICES, POLICIES } from './settings.js';
import { formatDate, formatRange } from './slots.js';
import { sql } from './db.js';

// Resend's own test sender works before the domain is verified, but only delivers to the Resend account's email.
const from = () => process.env.EMAIL_FROM || 'Set The Tone Lacrosse <onboarding@resend.dev>';
const LOGO = `${process.env.SITE_URL || 'https://stt-website-livid.vercel.app'}/assets/img/stt-logo.png`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (cents) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

const HEAD = "'Barlow Condensed','Arial Narrow',Arial,sans-serif";
const BODY = "'Barlow',Helvetica,Arial,sans-serif";

function layout({ title, intro, rows, extra = [], button, test }) {
  const row = ([k, v]) => `<tr>
    <td style="padding:12px 0;border-bottom:1px solid #262626;font:700 13px/1.4 ${HEAD};letter-spacing:1px;text-transform:uppercase;color:#A0A0A0;width:38%;vertical-align:top">${esc(k)}</td>
    <td style="padding:12px 0 12px 12px;border-bottom:1px solid #262626;font:500 16px/1.45 ${BODY};color:#F5F5F5;vertical-align:top;word-break:break-word">${esc(v)}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#0A0A0A" bgcolor="#0A0A0A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0A0A0A" style="background:#0A0A0A"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#161616" style="max-width:560px;background:#161616;border-top:5px solid #E1141C">
<tr><td align="center" style="padding:28px 24px 8px"><img src="${esc(LOGO)}" width="200" alt="Set The Tone Lacrosse" style="display:block;width:200px;max-width:70%;height:auto;border:0;color:#F5F5F5;font:700 20px ${HEAD}"></td></tr>
<tr><td style="padding:16px 24px 0"><h1 style="margin:0;font:italic 800 38px/1 ${HEAD};text-transform:uppercase;color:#F5F5F5">${esc(title)}</h1>
${test ? `<p style="margin:14px 0 0;padding:10px 12px;border:1px solid #E1141C;font:500 14px/1.4 ${BODY};color:#F5F5F5">Test order. No real money was charged.</p>` : ''}
<p style="margin:14px 0 10px;font:400 16px/1.6 ${BODY};color:#D0D0D0">${esc(intro)}</p></td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.map(row).join('')}</table></td></tr>
${button ? `<tr><td style="padding:24px 24px 0"><a href="${esc(button.url)}" style="display:inline-block;background:#E1141C;color:#FFFFFF;text-decoration:none;padding:14px 26px;font:italic 800 18px/1 ${HEAD};letter-spacing:1px;text-transform:uppercase">${esc(button.label)}</a></td></tr>` : ''}
${extra.map(([k, v]) => `<tr><td style="padding:22px 24px 0"><h2 style="margin:0 0 4px;font:italic 800 20px/1.1 ${HEAD};text-transform:uppercase;color:#F5F5F5">${esc(k)}</h2><p style="margin:0;font:400 15px/1.6 ${BODY};color:#D0D0D0">${esc(v)}</p></td></tr>`).join('')}
<tr><td style="padding:28px 24px 28px;font:400 14px/1.6 ${BODY};color:#A0A0A0"><a href="${BUSINESS.instagramUrl}" style="color:#F5F5F5">${BUSINESS.instagram}</a><br>${BUSINESS.name}</td></tr>
</table></td></tr></table></body></html>`;
}

const plain = ({ title, intro, rows, extra = [], button, test }) => [
  title.toUpperCase(), test ? 'Test order. No real money was charged.' : null, intro,
  rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
  button ? `${button.label}: ${button.url}` : null,
  ...extra.map(([k, v]) => `${k}\n${v}`),
  `${BUSINESS.name}\n${BUSINESS.instagram} ${BUSINESS.instagramUrl}`,
].filter(Boolean).join('\n\n');

const when = (o) => (o.starts_at ? [
  ['Date', formatDate(new Date(o.starts_at))], ['Time', formatRange(new Date(o.starts_at), o.minutes)], ['Location', o.location],
] : []);

export function customerEmail(o) {
  const dated = !!o.starts_at, service = SERVICES.find((s) => s.id === o.service_id);
  const reply = process.env.EMAIL_REPLY_TO;
  const content = {
    test: !o.livemode,
    title: o.slot_conflict ? 'Let\'s pick a new time' : dated ? 'You\'re booked!' : 'Order confirmed!',
    intro: o.slot_conflict
      ? 'Your payment went through, but the time you picked was taken before it finished. STT will contact you to set a new one.'
      : dated ? 'Your spot is locked in. Here are your details.' : 'Thanks for your order. Here are your details.',
    rows: [['Service', o.service_name], ...(o.slot_conflict ? [] : when(o)), ['Player', o.details.playerName], ['Amount paid', usd(o.amount_cents)], ['Order number', o.order_no]],
    button: o.receipt_url ? { label: 'View receipt', url: o.receipt_url } : null,
    extra: [
      ...(service?.bring ? [['What to bring', service.bring]] : []),
      ['Cancel or reschedule', POLICIES.cancellation],
      ['Questions?', `${reply ? `Reply to this email or write to ${reply}. You can also m` : 'M'}essage ${BUSINESS.instagram} on Instagram.`],
    ],
  };
  const subject = o.slot_conflict ? 'Your STT payment went through: let\'s pick a new time'
    : dated ? 'You\'re booked with Set The Tone Lacrosse' : 'Your STT order is confirmed';
  return { subject, html: layout(content), text: plain(content) };
}

export function ownerEmail(o) {
  const d = o.details;
  const content = {
    test: !o.livemode,
    title: o.slot_conflict ? 'Time conflict' : o.starts_at ? 'New booking' : 'New order',
    intro: o.slot_conflict ? 'This customer paid, but someone else got the time first. Contact them to set a new time.' : `${o.service_name} for ${d.playerName}.`,
    rows: [['Service', o.service_name], ...when(o), ['Amount paid', usd(o.amount_cents)], ['Order number', o.order_no],
      ['Player', d.playerName], ['Age', d.playerAge], ['Position', d.position], ['Experience', d.level],
      ['Parent / guardian', d.parentName || 'Not given (player is 18 or older)'], ['Email', d.email], ['Phone', d.phone],
      ['Emergency contact', `${d.emergencyName}, ${d.emergencyPhone}`], ['Waiver', 'Agreed'], ['Photo / video consent', 'Agreed']],
    button: o.receipt_url ? { label: 'View receipt', url: o.receipt_url } : null,
  };
  const subject = `${o.slot_conflict ? 'Time conflict' : o.starts_at ? 'New booking' : 'New order'}: ${o.service_name}${o.starts_at ? `, ${formatDate(new Date(o.starts_at))}` : ''}`;
  return { subject, html: layout(content), text: plain(content) };
}

async function send({ to, replyTo, key, mail }) {
  if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
  if (!to) throw new Error('OWNER_EMAIL is not set');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from: from(), to: [to], ...(replyTo ? { reply_to: replyTo } : {}), ...mail }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/** Sends whichever of the two emails has not gone out yet. Throws if one failed, so Stripe tries again. */
export async function sendOrderEmails(orderId) {
  const failures = [];
  // Claim first: only one run at a time can send, and a claim left behind by a crash frees up after 2 minutes.
  const [forCustomer] = await sql`update orders set customer_email_claimed_at = now()
    where id = ${orderId} and status = 'paid' and customer_email_sent_at is null
      and (customer_email_claimed_at is null or customer_email_claimed_at < now() - interval '2 minutes') returning *`;
  if (forCustomer) {
    try {
      await send({ to: forCustomer.email, replyTo: process.env.EMAIL_REPLY_TO, key: `${orderId}-customer`, mail: customerEmail(forCustomer) });
      await sql`update orders set customer_email_sent_at = now() where id = ${orderId}`;
    } catch (e) {
      failures.push(`customer: ${e.message}`);
      await sql`update orders set customer_email_claimed_at = null where id = ${orderId}`;
    }
  }
  const [forOwner] = await sql`update orders set owner_email_claimed_at = now()
    where id = ${orderId} and status = 'paid' and owner_email_sent_at is null
      and (owner_email_claimed_at is null or owner_email_claimed_at < now() - interval '2 minutes') returning *`;
  if (forOwner) {
    try {
      await send({ to: process.env.OWNER_EMAIL, replyTo: forOwner.email, key: `${orderId}-owner`, mail: ownerEmail(forOwner) });
      await sql`update orders set owner_email_sent_at = now() where id = ${orderId}`;
    } catch (e) {
      failures.push(`owner: ${e.message}`);
      await sql`update orders set owner_email_claimed_at = null where id = ${orderId}`;
    }
  }
  if (failures.length) throw new Error(`Email not sent. ${failures.join(' | ')}`);
}
