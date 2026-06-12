import { FailureCode, PaymentStatus } from '../entities/payment.entity';
import { ProviderCode } from '../entities/project-provider.entity';

export interface InitiatePaymentInput {
  amount: number; // minor units
  currency: string;
  paymentId: string; // our internal id, echoed back in webhooks
  successUrl: string;
  cancelUrl: string;
}

export interface ChargeTokenInput {
  amount: number;
  currency: string;
  paymentId: string;
  providerToken: string; // saved payment method token
}

export interface ProviderPaymentResult {
  providerPaymentId: string;
  status: Extract<
    PaymentStatus,
    'pending' | 'succeeded' | 'failed' | 'requires_action'
  >;
  redirectUrl?: string; // present for redirect/3DS flows
  failureCode?: FailureCode; // already normalized by the adapter
  providerFailureCode?: string; // raw PSP code, for support
  raw?: unknown; // stored to payments.provider_data
}

export interface WebhookEventParsed {
  providerEventId: string; // dedup key
  providerPaymentId: string;
  type: 'payment.succeeded' | 'payment.failed';
  failureCode?: FailureCode;
  providerFailureCode?: string;
  raw?: unknown;
}

/**
 * The seam. One adapter per PSP. Adapters translate PSP dialects into
 * the unified types above — PSP weirdness never leaks past this interface.
 */
export interface PaymentProvider {
  readonly code: ProviderCode;
  initiatePayment(input: InitiatePaymentInput): Promise<ProviderPaymentResult>;
  chargeSavedMethod(input: ChargeTokenInput): Promise<ProviderPaymentResult>;
  parseWebhook(
    body: Record<string, unknown>,
    headers: Record<string, string>,
  ): WebhookEventParsed;
}
