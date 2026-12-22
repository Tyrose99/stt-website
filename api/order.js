// GET /api/order?token=...: the confirmation screen asks this whether the payment went through.
// If Stripe's webhook has not arrived yet, the server asks Stripe directly. Emails are only sent by the webhook.
import { orderByToken, recordPayment, publicOrder } from './_lib/orders.js';
import { stripe } from './_lib/stripe.js';
import { json } from './_lib/http.js';

export async function GET(request) {
  try {
    let order = await orderByToken(new URL(request.url).searchParams.get('token'));
    if (!order) return json({ error: 'Order not found.' }, 404);
    if (order.status === 'pending' && order.stripe_session_id) {
      const session = await stripe().checkout.sessions.retrieve(order.stripe_session_id);
      order = (await recordPayment(session)) || order;
    }
    return json(publicOrder(order));
  } catch (e) {
    console.error('[order]', e.message);
    return json({ error: 'Could not check the order.' }, 500);
  }
}
