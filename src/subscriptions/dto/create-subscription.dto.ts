import { IsNotEmpty, IsString } from 'class-validator';

export class CreateSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  customerExternalId: string;

  @IsString()
  @IsNotEmpty()
  planId: string;

  // saved payment method to charge each cycle
  @IsString()
  @IsNotEmpty()
  paymentMethodId: string;

  @IsString()
  @IsNotEmpty()
  idempotencyKey: string;
}
