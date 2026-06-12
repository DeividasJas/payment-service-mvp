import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { Subscription } from '../entities/subscription.entity';
import { ApiKeyGuard } from '../projects/api-key.guard';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { SubscriptionsService } from './subscriptions.service';

@Controller('v1/subscriptions')
@UseGuards(ApiKeyGuard)
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Post()
  create(
    @Req() req: Request & { projectId: string },
    @Body() dto: CreateSubscriptionDto,
  ): Promise<Subscription> {
    return this.subscriptionsService.createSubscription(req.projectId, dto);
  }

  @Get(':id')
  getOne(
    @Req() req: Request & { projectId: string },
    @Param('id') id: string,
  ): Promise<Subscription> {
    return this.subscriptionsService.getSubscription(id, req.projectId);
  }

  @Delete(':id')
  cancel(
    @Req() req: Request & { projectId: string },
    @Param('id') id: string,
  ): Promise<Subscription> {
    return this.subscriptionsService.cancelSubscription(id, req.projectId);
  }
}
