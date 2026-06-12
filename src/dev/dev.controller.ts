import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { Customer } from '../entities/customer.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { Plan } from '../entities/plan.entity';
import { Project } from '../entities/project.entity';
import { PaymentsService } from '../payments/payments.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';

/**
 * Dev-only helpers replacing things that exist outside the service in
 * production: PSPs sending webhooks and the billing cron. Not part of the API.
 */
@Controller('dev')
export class DevController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly subscriptionsService: SubscriptionsService,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(Customer)
    private readonly customers: Repository<Customer>,
    @InjectRepository(PaymentMethod)
    private readonly paymentMethods: Repository<PaymentMethod>,
    private readonly config: ConfigService,
  ) {}

  /**
   * Simulate a PSP delivering a webhook. Pass eventId to replay the SAME
   * event (demos dedup); omit it for a fresh event. outcome: 'ok' | 'fail'.
   */
  @Post('webhooks/:provider/deliver')
  deliver(
    @Param('provider') provider: string,
    @Body()
    body: {
      providerPaymentId: string;
      outcome?: 'ok' | 'fail';
      eventId?: string;
    },
  ) {
    const outcome = body.outcome ?? 'ok';
    const eventId = body.eventId ?? `evt_${randomUUID()}`;

    // each fake PSP speaks its own dialect — exactly like real PSPs
    const payload: Record<string, unknown> =
      provider === 'fake_a'
        ? { event_id: eventId, payment_ref: body.providerPaymentId, outcome }
        : {
            id: eventId,
            object: body.providerPaymentId,
            status:
              outcome === 'ok'
                ? 'payment_intent.succeeded'
                : 'payment_intent.payment_failed',
          };

    return this.paymentsService.handleProviderWebhook(provider, payload, {
      'x-fake-signature': 'valid',
    });
  }

  /** Manually trigger the billing engine tick (production: cron). */
  @Post('billing/run')
  runBilling() {
    return this.subscriptionsService.runBilling();
  }

  /** Seeded demo ids — convenience for the Bruno collection. */
  @Get('seed-info')
  async seedInfo() {
    const project = await this.projects.findOneBy({ name: 'demo-project' });
    if (!project) throw new NotFoundException('demo project not seeded yet');

    const plan = await this.plans.findOneBy({ projectId: project.id });
    const customer = await this.customers.findOneBy({ projectId: project.id });
    const methods = customer
      ? await this.paymentMethods.findBy({ customerId: customer.id })
      : [];

    return {
      projectId: project.id,
      apiKey: this.config.get<string>('DEMO_API_KEY'),
      planId: plan?.id,
      customerExternalId: customer?.externalId,
      goodPaymentMethodId: methods.find((m) => m.providerToken === 'tok_good')
        ?.id,
      failingPaymentMethodId: methods.find(
        (m) => m.providerToken === 'tok_fail',
      )?.id,
    };
  }
}
