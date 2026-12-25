import { reportServerError } from '@seawatts/analytics/errors';
import { authDb } from '@seawatts/db/auth-client';
import type { stripeSubscriptionStatusEnum } from '@seawatts/db/schema/enums';
import { Orgs } from '@seawatts/db/schema/organizations';
import { constructWebhookEvent } from '@seawatts/stripe';
import { eq } from 'drizzle-orm';
import { type NextRequest, NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { recordWebhook, type WebhookHandling } from '~/server/webhook-received';

type Delivery = { handling: WebhookHandling; type?: string };

export async function POST(req: NextRequest) {
  const started = performance.now();
  const delivery: Delivery = { handling: 'handled' };
  const response = await receive(req, delivery);
  recordWebhook({
    ...delivery,
    source: 'stripe',
    started,
    status: response.status,
  });
  return response;
}

async function receive(req: NextRequest, delivery: Delivery) {
  // Get the webhook signature from headers
  const signature = req.headers.get('stripe-signature');

  if (!signature) {
    return NextResponse.json(
      { error: 'Missing stripe-signature header' },
      { status: 400 },
    );
  }

  let event: Stripe.Event;
  try {
    // Construct and verify the webhook event from the raw body
    event = await constructWebhookEvent(await req.text(), signature);
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }
  delivery.type = event.type;

  try {
    // Handle different event types
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;

        // Update org with Stripe customer and subscription info
        if (
          session.metadata?.orgId &&
          session.customer &&
          session.subscription
        ) {
          await authDb
            .update(Orgs)
            .set({
              stripeCustomerId: session.customer as string,
              stripeSubscriptionId: session.subscription as string,
              stripeSubscriptionStatus: 'active',
            })
            .where(eq(Orgs.id, session.metadata.orgId));
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object;

        // Update subscription status
        if (subscription.metadata?.orgId) {
          await authDb
            .update(Orgs)
            .set({
              stripeSubscriptionId: subscription.id,
              stripeSubscriptionStatus:
                subscription.status as (typeof stripeSubscriptionStatusEnum.enumValues)[number],
            })
            .where(eq(Orgs.id, subscription.metadata.orgId));
        }
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object;

        // Update subscription status to canceled
        if (subscription.metadata?.orgId) {
          await authDb
            .update(Orgs)
            .set({
              stripeSubscriptionStatus: 'canceled',
            })
            .where(eq(Orgs.id, subscription.metadata.orgId));
        }
        break;
      }

      case 'customer.subscription.trial_will_end': {
        const subscription = event.data.object;

        // Log trial ending for monitoring
        if (subscription.metadata?.orgId) {
          console.log(
            `Trial ending for organization ${subscription.metadata.orgId} on subscription ${subscription.id}`,
          );
        }
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice & {
          subscription?: string | Stripe.Subscription | null;
        };

        // Update subscription status to active if it was past_due
        const subscriptionId =
          typeof invoice.subscription === 'string'
            ? invoice.subscription
            : invoice.subscription?.id;

        if (subscriptionId) {
          const org = await authDb
            .select()
            .from(Orgs)
            .where(eq(Orgs.stripeSubscriptionId, subscriptionId))
            .limit(1)
            .then((rows) => rows[0]);

          if (org && org.stripeSubscriptionStatus === 'past_due') {
            await authDb
              .update(Orgs)
              .set({
                stripeSubscriptionStatus: 'active',
              })
              .where(eq(Orgs.id, org.id));
          }
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice & {
          subscription?: string | Stripe.Subscription | null;
        };

        // Update subscription status to past_due
        const subscriptionId =
          typeof invoice.subscription === 'string'
            ? invoice.subscription
            : invoice.subscription?.id;

        if (subscriptionId) {
          const org = await authDb
            .select()
            .from(Orgs)
            .where(eq(Orgs.stripeSubscriptionId, subscriptionId))
            .limit(1)
            .then((rows) => rows[0]);

          if (org) {
            await authDb
              .update(Orgs)
              .set({
                stripeSubscriptionStatus: 'past_due',
              })
              .where(eq(Orgs.id, org.id));
          }
        }
        break;
      }

      case 'customer.updated': {
        const customer = event.data.object;

        // Log customer updates for monitoring
        console.log(`Customer ${customer.id} updated`);
        break;
      }

      case 'customer.deleted': {
        const customer = event.data.object;

        // Log customer deletion for monitoring
        console.log(`Customer ${customer.id} deleted`);
        break;
      }

      default:
        // Counted as ignored on the webhook_received event.
        delivery.handling = 'ignored';
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    // A 500 makes Stripe retry the delivery.
    await reportServerError(error, {
      area: 'webhook.stripe',
      code: 'HANDLER_FAILED',
    });
    return NextResponse.json(
      { error: 'Webhook handler failed' },
      { status: 500 },
    );
  }
}
