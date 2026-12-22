// POST /api/stripe-webhook: Stripe calls this when a payment completes or a checkout expires.
// The signature proves it really came from Stripe. Confirmation emails are sent from here only.
import Stripe from 'stripe';
import { stripe, live } from './_lib/stripe.js';
import { recordPayment, cancelOrder } from './_lib/orders.js';
import { sendOrderEmails } from './_lib/emails.js';
import { sql } from './_lib/db.js';
import { json } from './_lib/http.js';

export async function POST(request) {
  const raw = await request.text();
  let event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, request.headers.get('stripe-signature') || '', process.env.STRIPE_WEBHOOK_SECRET || '');
  } catch (e) {
    console.error('[webhook] rejected:', e instanceof Stripe.errors.StripeSignatureVerificationError ? 'bad signature' : e.message);
    return json({ error: 'Invalid signature' }, 400);
  }
  if (event.livemode !== live) return json({ ignored: true });

  try {
    const session = event.data.object;
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const order = await recordPayment(session);
      if (order) await sendOrderEmails(order.id);
    } else if (event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed') {
      const [o] = await sql`select id from orders where stripe_session_id = ${session.id} and status = 'pending'`;
      if (o) await cancelOrder(o.id);
    }
    return json({ received: true });
  } catch (e) {
    // An error answer makes Stripe try again later. Finished parts are never repeated.
    console.error('[webhook]', event.type, e.message);
    return json({ error: 'Will retry' }, 500);
  }
}
