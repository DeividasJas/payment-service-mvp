import {
  IsIn,
  IsInt,
  IsISO4217CurrencyCode,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUrl,
} from 'class-validator';
import type { ProviderCode } from '../../entities/project-provider.entity';

export class CreateCheckoutDto {
  // consuming project's user id
  @IsString()
  @IsNotEmpty()
  customerExternalId: string;

  // minor units (cents)
  @IsInt()
  @IsPositive()
  amount: number;

  @IsISO4217CurrencyCode()
  currency: string;

  // omit = service picks by project config priority
  @IsOptional()
  @IsIn(['fake_a', 'fake_b'])
  provider?: ProviderCode;

  // groups retry attempts of one logical purchase
  @IsString()
  @IsNotEmpty()
  orderReference: string;

  @IsUrl({ require_tld: false })
  successUrl: string;

  @IsUrl({ require_tld: false })
  cancelUrl: string;

  // client-generated — same key twice = same operation, no double charge
  @IsString()
  @IsNotEmpty()
  idempotencyKey: string;
}
