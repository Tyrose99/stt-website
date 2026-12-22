# website-template
## Booking and payments

Everything Anthony can change (prices, days, hours, days off, locations, waiver, policies) is in **`api/_lib/settings.js`**.
The panel is `booking.js`. The server is `/api`. Orders are saved in the Neon database `stt-bookings`.
Open `/api/setup-check` on the site to see what is still missing (names only, never values).

Variables to add in Vercel (Project > Settings > Environment Variables), never in the code:

| Name | What it is |
|---|---|
| `DATABASE_URL` | Added automatically by the Neon database (Preview and Development only until launch) |
| `STRIPE_SECRET_KEY` | Stripe test key, starts with `sk_test_` |
| `STRIPE_WEBHOOK_SECRET` | From the Stripe webhook, starts with `whsec_` |
| `RESEND_API_KEY` | From Resend, starts with `re_` |
| `OWNER_EMAIL` | Where new booking emails go |
| `EMAIL_FROM` | Only after the domain is verified: `Set The Tone Lacrosse <bookings@setthetonelacrosse.com>` |
| `EMAIL_REPLY_TO` | Optional: the address customers reach when they reply |

Stripe webhook: address `<site>/api/stripe-webhook`, events `checkout.session.completed`, `checkout.session.expired`,
`checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`.

`PAYMENT_MODE` in `settings.js` is `'test'`: real Stripe keys are refused until it is changed to `'live'`.
