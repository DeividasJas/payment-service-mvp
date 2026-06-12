import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiKeyGuard } from '../projects/api-key.guard';
import { CheckoutResponseDto } from './dto/checkout-response.dto';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { PaymentsService } from './payments.service';

// thin by design — all logic lives in PaymentsService
@Controller('v1/checkouts')
@UseGuards(ApiKeyGuard)
export class CheckoutsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  create(
    @Req() req: Request & { projectId: string },
    @Body() dto: CreateCheckoutDto,
  ): Promise<CheckoutResponseDto> {
    return this.paymentsService.createCheckout(req.projectId, dto);
  }
}
