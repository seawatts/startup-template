import { env } from './env';

// Payments are on when the app has a Stripe key, and off otherwise: nobody
// pays, every feature is open and nothing about plans is shown. Kept apart
// from the client so asking loads no Stripe SDK.
export function paymentsOn(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY);
}
