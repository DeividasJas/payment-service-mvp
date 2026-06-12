import { PaymentStatus } from '../../entities/payment.entity';

export class CheckoutResponseDto {
  paymentId: string;
  status: PaymentStatus;
  // present for redirect/3DS flows — checkout page follows it; absent = settled
  nextAction?: {
    type: 'redirect' | 'challenge_3ds';
    url: string;
  };
}
