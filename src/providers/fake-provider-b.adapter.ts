import { Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  ChargeTokenInput,
  InitiatePaymentInput,
  PaymentProvider,
  ProviderPaymentResult,
  WebhookEventParsed,
} from './payment-provider.interface';

/**
 * Simulates an API-first PSP (Stripe-style): different event names, different
 * failure codes, sometimes requires a 3DS action. The adapter normalizes all
 * of it — callers never see the dialect.
 */
@Injectable()
export class FakeProviderB implements PaymentProvider {
  readonly code = 'fake_b' as const;

  async initiatePayment(
    input: InitiatePaymentInput,
  ): Promise<ProviderPaymentResult> {
    const providerPaymentId = `fb_${randomUUID()}`;
    // amounts >= 500_00 minor units trigger a simulated 3DS challenge
    if (input.amount >= 50000) {
      return {
        providerPaymentId,
        status: 'requires_action',
        redirectUrl: `https://fake-b.example/3ds/${providerPaymentId}`,
        raw: { simulated: true, challenge: '3ds' },
      };
    }
    return {
      providerPaymentId,
      status: 'pending',
      raw: { simulated: true },
    };
  }

  async chargeSavedMethod(
    input: ChargeTokenInput,
  ): Promise<ProviderPaymentResult> {
    if (input.providerToken.includes('fail')) {
      return {
        providerPaymentId: `fb_${randomUUID()}`,
        status: 'failed',
        // same business meaning as FakeProviderA's FA_51 — normalized to one code
        failureCode: 'insufficient_funds',
        providerFailureCode: 'insufficient_funds_b',
        raw: { simulated: true },
      };
    }
    return {
      providerPaymentId: `fb_${randomUUID()}`,
      status: 'succeeded',
      raw: { simulated: true },
    };
  }

  parseWebhook(
    body: Record<string, unknown>,
    headers: Record<string, string>,
  ): WebhookEventParsed {
    if (headers['x-fake-signature'] !== 'valid') {
      throw new UnauthorizedException('invalid webhook signature');
    }
    // note the different dialect vs provider A: id/object/status fields
    return {
      providerEventId: String(body.id),
      providerPaymentId: String(body.object),
      type:
        body.status === 'payment_intent.succeeded'
          ? 'payment.succeeded'
          : 'payment.failed',
      failureCode:
        body.status === 'payment_intent.succeeded'
          ? undefined
          : 'card_declined',
      providerFailureCode:
        body.status === 'payment_intent.succeeded'
          ? undefined
          : String(body.decline_code ?? 'generic_decline'),
      raw: body,
    };
  }
}
