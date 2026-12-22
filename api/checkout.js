// POST /api/checkout: checks everything, holds the time, and opens a Stripe payment page.
// The price always comes from settings.js, never from the browser.
import { createHash } from 'node:crypto';
import { CALENDARS, POLICIES, TEST_AMOUNT } from './_lib/settings.js';
import { validateOrder } from './_lib/validate.js';
import { findSlot, takeSeat, formatDate, formatRange } from './_lib/slots.js';
import { newOrderNo, newToken, orderByToken, cancelOrder, recordPayment } from './_lib/orders.js';
import { stripe, paymentsReady, live } from './_lib/stripe.js';
import { sql } from './_lib/db.js';
import { json } from './_lib/http.js';

const PAY_MINUTES = 31;    // Stripe's shortest allowed checkout is 30 minutes
const HOLD_MINUTES = 36;   // hold the time a little longer than the payment page lives
const MAX_OPEN = 8;        // unpaid checkouts one connection can have open at once
const TAKEN = { code: 'slot_taken', error: 'That time was just booked, please pick another.' };

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const { ok, fields, details, service } = validateOrder(body);
  if (!ok) return json({ code: 'invalid', error: 'Please check the highlighted fields.', fields }, 400);
  if (!paymentsReady()) return json({ code: 'not_ready', error: 'Online payment is not set up yet.' }, 503);

  const testAmount = service.price == null;
  if (testAmount && live) return json({ code: 'no_price', error: 'This service is not available to order online yet.' }, 409);
  const cents = Math.round((testAmount ? TEST_AMOUNT : service.price) * 100);

  let start = null;
  if (service.calendar) {
    if (!body.start) return json({ code: 'invalid', error: 'Pick a date and time.', fields: { start: 'Pick a date and time.' } }, 400);
    start = findSlot(service.calendar, body.start);
    if (!start) return json({ code: 'slot_taken', error: 'That time is not available, please pick another.' }, 409);
  }

  let order = null;
  try {
    // Coming back from an unpaid checkout: close the old payment page first, then let go of its time.
    const old = await orderByToken(body.replace);
    if (old?.status === 'paid') return json({ code: 'already_paid', token: old.token }, 409);
    if (old?.status === 'pending') {
      if (old.stripe_session_id) {
        try { await stripe().checkout.sessions.expire(old.stripe_session_id); } catch {
          const s = await stripe().checkout.sessions.retrieve(old.stripe_session_id);
          if (s.status === 'complete') { await recordPayment(s); return json({ code: 'already_paid', token: old.token }, 409); }
          if (s.status !== 'expired') throw new Error('Could not close the earlier checkout');
        }
      }
      await cancelOrder(old.id);
    }

    const ip = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    const ipHash = createHash('sha256').update(`${ip}|${process.env.DATABASE_URL}`).digest('hex');
    const [{ n }] = await sql`select count(*)::int as n from orders
      where ip_hash = ${ipHash} and status = 'pending' and created_at > now() - interval '36 minutes'`;
    if (n >= MAX_OPEN) return json({ code: 'slow_down', error: 'Too many open checkouts. Please wait a few minutes and try again.' }, 429);

    const minutes = service.calendar ? CALENDARS[service.calendar].minutes : null;
    [order] = await sql`insert into orders (order_no, token, service_id, service_name, amount_cents, test_amount, livemode, calendar, starts_at,
        minutes, location, details, email, ip_hash, waiver_text, media_text)
      values (${newOrderNo()}, ${newToken()}, ${service.id}, ${service.name}, ${cents}, ${testAmount}, ${live}, ${service.calendar},
        ${start ? start.toISOString() : null}, ${minutes}, ${service.location}, ${JSON.stringify(details)}::jsonb, ${details.email}, ${ipHash},
        ${POLICIES.waiver}, ${POLICIES.media})
      returning *`;

    if (start && !(await takeSeat(service.calendar, start, order.id, HOLD_MINUTES))) {
      await cancelOrder(order.id);
      return json(TAKEN, 409);
    }

    const origin = new URL(request.url).origin;
    const session = await stripe().checkout.sessions.create({
      mode: 'payment',
      customer_email: details.email,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'usd', unit_amount: cents,
          product_data: {
            name: service.name + (testAmount ? ' (test amount, price not set)' : ''),
            description: start ? `${formatDate(start)}, ${formatRange(start, minutes)}` : `Order ${order.order_no}`,
          },
        },
      }],
      metadata: { order_id: order.id, order_no: order.order_no },
      payment_intent_data: { description: `${order.order_no} ${service.name}`, metadata: { order_id: order.id, order_no: order.order_no } },
      expires_at: Math.floor(Date.now() / 1000) + PAY_MINUTES * 60,
      success_url: `${origin}/?order=${order.token}`,
      cancel_url: `${origin}/?order=${order.token}&cancelled=1`,
    }, { idempotencyKey: `checkout-${order.id}` });
    await sql`update orders set stripe_session_id = ${session.id} where id = ${order.id}`;
    return json({ url: session.url, token: order.token });
  } catch (e) {
    console.error('[checkout]', order?.order_no || '', e.message);
    if (order) await cancelOrder(order.id).catch(() => {});
    return json({ code: 'failed', error: 'Something went wrong opening the payment page. You have not been charged. Please try again.' }, 502);
  }
}
