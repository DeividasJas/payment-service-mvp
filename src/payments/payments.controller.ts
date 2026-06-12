import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { Payment } from '../entities/payment.entity';
import { ApiKeyGuard } from '../projects/api-key.guard';
import { PaymentsService } from './payments.service';

@Controller('v1/payments')
@UseGuards(ApiKeyGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get(':id')
  getOne(
    @Req() req: Request & { projectId: string },
    @Param('id') id: string,
  ): Promise<Payment> {
    return this.paymentsService.getPayment(id, req.projectId);
  }

  // one list endpoint, three filters — each flow has its own grouping handle:
  // orderReference (one-time), subscriptionId (recurring), customerExternalId (both)
  @Get()
  list(
    @Req() req: Request & { projectId: string },
    @Query('orderReference') orderReference?: string,
    @Query('subscriptionId') subscriptionId?: string,
    @Query('customerExternalId') customerExternalId?: string,
  ): Promise<Payment[]> {
    const filters = [orderReference, subscriptionId, customerExternalId].filter(
      Boolean,
    );
    if (filters.length !== 1) {
      throw new BadRequestException(
        'provide exactly one of: orderReference, subscriptionId, customerExternalId',
      );
    }
    if (orderReference)
      return this.paymentsService.findByOrderReference(
        req.projectId,
        orderReference,
      );
    if (subscriptionId)
      return this.paymentsService.findBySubscription(
        req.projectId,
        subscriptionId,
      );
    return this.paymentsService.findByCustomer(
      req.projectId,
      customerExternalId!,
    );
  }
}
