import { PaymentStatus } from '../entities/payment.entity';

/**
 * key = state the payment is IN now; value = states it may move INTO.
 * Absent self-transitions make duplicate webhooks no-ops; absent backward
 * transitions make out-of-order webhooks no-ops.
 */
export const TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  created: ['pending', 'failed'],
  pending: ['succeeded', 'failed', 'requires_action'],
  requires_action: ['pending', 'failed'],
  succeeded: ['partially_refunded', 'refunded'],
  partially_refunded: ['refunded'],
  failed: [], // terminal — retry = NEW payment row
  refunded: [], // terminal
};

export function canTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return TRANSITIONS[from].includes(to);
}
