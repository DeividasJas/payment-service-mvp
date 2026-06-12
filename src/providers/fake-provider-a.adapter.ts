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
 * Simulates a redirect-flow PSP (PayPal-style): initiate returns a redirect
 * URL, outcome arrives later via webhook. Webhooks are triggered manually
 * through the dev controller.
 */
@Injectable()
export class FakeProviderA implements PaymentProvider {
  readonly code = 'fake_a' as const;

  async initiatePayment(
    input: InitiatePaymentInput,
  ): Promise<ProviderPaymentResult> {
    const providerPaymentId = `fa_${randomUUID()}`;
    return {
      providerPaymentId,
      status: 'pending',
      redirectUrl: `https://fake-a.example/checkout/${providerPaymentId}`,
      raw: { simulated: true, input },
    };
  }

  async chargeSavedMethod(
    input: ChargeTokenInput,
  ): Promise<ProviderPaymentResult> {
    // token containing "fail" simulates a soft decline — lets the demo show dunning
    if (input.providerToken.includes('fail')) {
      return {
        providerPaymentId: `fa_${randomUUID()}`,
        status: 'failed',
        failureCode: 'insufficient_funds',
        providerFailureCode: 'FA_51',
        raw: { simulated: true },
      };
    }
    return {
      providerPaymentId: `fa_${randomUUID()}`,
      status: 'succeeded',
      raw: { simulated: true },
    };
  }

  parseWebhook(
    body: Record<string, unknown>,
    headers: Record<string, string>,
  ): WebhookEventParsed {
    // real adapter verifies HMAC over the raw body; fake checks a header
    if (headers['x-fake-signature'] !== 'valid') {
      throw new UnauthorizedException('invalid webhook signature');
    }
    return {
      providerEventId: String(body.event_id),
      providerPaymentId: String(body.payment_ref),
      type: body.outcome === 'ok' ? 'payment.succeeded' : 'payment.failed',
      failureCode: body.outcome === 'ok' ? undefined : 'card_declined',
      providerFailureCode:
        body.outcome === 'ok' ? undefined : String(body.code ?? 'FA_05'),
      raw: body,
    };
  }
}
