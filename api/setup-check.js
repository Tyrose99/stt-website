// GET /api/setup-check: open in a browser to see what still needs to be added in Vercel. Shows names only, never values.
import { PAYMENT_MODE, SERVICES } from './_lib/settings.js';
import { paymentsReady } from './_lib/stripe.js';
import { json } from './_lib/http.js';

export function GET() {
  const missing = ['DATABASE_URL', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'RESEND_API_KEY', 'OWNER_EMAIL'].filter((n) => !process.env[n]);
  return json({
    ready: !missing.length && paymentsReady(), mode: PAYMENT_MODE, missing,
    ...(process.env.STRIPE_SECRET_KEY && !paymentsReady() ? { problem: `STRIPE_SECRET_KEY is not a ${PAYMENT_MODE} key` } : {}),
    optionalNotSet: ['EMAIL_FROM', 'EMAIL_REPLY_TO'].filter((n) => !process.env[n]),
    pricesNotSet: SERVICES.filter((s) => s.price == null).map((s) => s.name),
  });
}
