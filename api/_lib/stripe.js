import Stripe from 'stripe';
import { PAYMENT_MODE } from './settings.js';

export const live = PAYMENT_MODE === 'live';
const key = () => process.env.STRIPE_SECRET_KEY || '';

/** Only accept a key that matches the mode, so a real key can never be used while testing. */
export const paymentsReady = () => new RegExp(`^(sk|rk)_${live ? 'live' : 'test'}_`).test(key());

let client = null;
export const stripe = () => {
  if (!paymentsReady()) throw new Error(`STRIPE_SECRET_KEY is missing or is not a ${PAYMENT_MODE} key`);
  client ||= new Stripe(key(), { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2, timeout: 15000 });
  return client;
};
