import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { PaymentsService } from './payments.service';

/**
 * PSP-facing — no API-key guard; authenticity comes from the webhook
 * signature, verified inside the adapter. Thin by design.
 */
@Controller('v1/webhooks')
export class WebhooksController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(':provider')
  @HttpCode(200)
  receive(
    @Param('provider') provider: string,
    @Body() body: Record<string, unknown>,
    @Headers() headers: Record<string, string>,
  ) {
    return this.paymentsService.handleProviderWebhook(provider, body, headers);
  }
}
