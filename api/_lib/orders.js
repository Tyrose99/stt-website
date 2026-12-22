import { randomBytes, randomInt } from 'node:crypto';
import { sql } from './db.js';
import { stripe, live } from './stripe.js';
import { takeSeat, releaseSeat, formatDate, formatRange } from './slots.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no lookalikes (0/O, 1/I/L)
export const newOrderNo = () => 'STT-' + Array.from({ length: 7 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const newToken = () => randomBytes(24).toString('hex');
export const isToken = (t) => typeof t === 'string' && /^[0-9a-f]{48}$/.test(t);

export const orderByToken = async (token) => (isToken(token) ? (await sql`select * from orders where token = ${token}`)[0] : undefined);

export const cancelOrder = async (id) => {
  await releaseSeat(id);
  await sql`update orders set status = 'expired' where id = ${id} and status = 'pending'`;
};

/**
 * Record a payment that STRIPE says is complete. Safe to run more than once.
 * `session` must come from Stripe itself (a signed webhook or a server lookup), never the browser.
 */
export async function recordPayment(session) {
  if (session.payment_status !== 'paid' || session.livemode !== live) return null;
  const id = session.metadata?.order_id;
  const [order] = id ? await sql`select * from orders where id::text = ${id}` : [];
  if (!order) return null;
  if (order.stripe_session_id && order.stripe_session_id !== session.id) throw new Error(`Session mismatch for ${order.order_no}`);
  if (session.amount_total !== order.amount_cents || session.currency !== 'usd') throw new Error(`Amount mismatch for ${order.order_no}`);
  if (order.status === 'paid') return order;

  let conflict = false;
  if (order.calendar) {
    const kept = await sql`update slots set hold_until = null where order_id = ${order.id} returning seat`;
    // the hold ran out before the payment was reported: take the time again if it is still free
    if (!kept.length) conflict = !(await takeSeat(order.calendar, new Date(order.starts_at), order.id, null));
  }
  let receipt = null;
  try {
    const full = await stripe().checkout.sessions.retrieve(session.id, { expand: ['payment_intent.latest_charge'] });
    receipt = full.payment_intent?.latest_charge?.receipt_url || null;
  } catch (e) { console.error('[receipt]', order.order_no, e.message); }
  const [paid] = await sql`update orders set status = 'paid', paid_at = coalesce(paid_at, now()), slot_conflict = ${conflict},
      stripe_session_id = ${session.id}, livemode = ${session.livemode}, receipt_url = ${receipt}
    where id = ${order.id} returning *`;
  return paid;
}

/** What the confirmation screen may see. No contact details. */
export const publicOrder = (o) => ({
  status: o.status, orderNo: o.order_no, service: o.service_name, serviceId: o.service_id,
  date: o.starts_at ? formatDate(new Date(o.starts_at)) : null,
  time: o.starts_at ? formatRange(new Date(o.starts_at), o.minutes) : null,
  location: o.location, amount: o.amount_cents / 100, test: !o.livemode, conflict: o.slot_conflict,
});
