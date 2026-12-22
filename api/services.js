// GET /api/services: what the booking panel shows (names, prices, choices, policies). Nothing secret.
import { SERVICES, POSITIONS, LEVELS, POLICIES, PAYMENT_MODE, TEST_AMOUNT } from './_lib/settings.js';
import { paymentsReady } from './_lib/stripe.js';
import { json } from './_lib/http.js';

export function GET() {
  return json({
    services: SERVICES.map(({ id, name, blurb, price, calendar }) => ({ id, name, blurb, price, needsDate: !!calendar })),
    positions: POSITIONS, levels: LEVELS,
    policies: { waiver: POLICIES.waiver, media: POLICIES.media },
    testMode: PAYMENT_MODE !== 'live', testAmount: PAYMENT_MODE !== 'live' ? TEST_AMOUNT : null,
    paymentsReady: paymentsReady(),
  });
}
