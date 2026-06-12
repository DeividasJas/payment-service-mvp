import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThanOrEqual, Repository } from 'typeorm';
import { Customer } from '../entities/customer.entity';
import { FailureCode } from '../entities/payment.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { Plan } from '../entities/plan.entity';
import { Subscription } from '../entities/subscription.entity';
import { PaymentsService } from '../payments/payments.service';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';

// failures retrying cannot fix — dunning short-circuits straight to canceled
const HARD_DECLINES: FailureCode[] = [
  'card_stolen',
  'card_expired',
  'fraud_suspected',
];
// retry schedule in days: 1st retry after 1 day, 2nd after 3, 3rd after 7
const RETRY_DAYS = [1, 3, 7];

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    @InjectRepository(Subscription)
    private readonly subscriptions: Repository<Subscription>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(Customer)
    private readonly customers: Repository<Customer>,
    @InjectRepository(PaymentMethod)
    private readonly paymentMethods: Repository<PaymentMethod>,
    private readonly paymentsService: PaymentsService,
  ) {}

  async createSubscription(
    projectId: string,
    dto: CreateSubscriptionDto,
  ): Promise<Subscription> {
    // idempotency: same key = same operation → return the existing subscription
    const existing = await this.subscriptions.findOneBy({
      idempotencyKey: dto.idempotencyKey,
    });
    if (existing) return existing;

    const customer = await this.customers.findOneBy({
      projectId,
      externalId: dto.customerExternalId,
    });
    if (!customer) throw new NotFoundException('customer not found');

    const plan = await this.plans.findOneBy({ id: dto.planId, projectId });
    if (!plan) throw new NotFoundException('plan not found');

    const method = await this.paymentMethods.findOneBy({
      id: dto.paymentMethodId,
      customerId: customer.id,
    });
    if (!method) throw new NotFoundException('payment method not found');

    const active = await this.subscriptions.findOneBy({
      customerId: customer.id,
      planId: plan.id,
      status: In(['active', 'past_due']),
    });
    if (active)
      throw new ConflictException('customer already subscribed to this plan');

    const now = new Date();
    const subscription = await this.subscriptions.save(
      this.subscriptions.create({
        projectId,
        customerId: customer.id,
        planId: plan.id,
        paymentMethodId: method.id,
        idempotencyKey: dto.idempotencyKey,
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: this.addInterval(now, plan),
        nextBillingAt: now, // first charge happens immediately
      }),
    );

    await this.billSubscription(subscription);
    return this.getSubscription(subscription.id, projectId);
  }

  async cancelSubscription(
    id: string,
    projectId: string,
  ): Promise<Subscription> {
    const subscription = await this.getSubscription(id, projectId);
    subscription.status = 'canceled';
    subscription.canceledAt = new Date();
    subscription.nextBillingAt = null;
    return this.subscriptions.save(subscription);
  }

  async getSubscription(id: string, projectId: string): Promise<Subscription> {
    // scoped by projectId — one tenant's key can never read another tenant's subscription
    const subscription = await this.subscriptions.findOneBy({ id, projectId });
    if (!subscription)
      throw new NotFoundException(`subscription ${id} not found`);
    return subscription;
  }

  /**
   * The billing engine tick. Production: cron every few minutes.
   * MVP: triggered manually via POST /dev/billing/run.
   */
  async runBilling(): Promise<{ processed: number }> {
    const due = await this.subscriptions.find({
      where: {
        status: In(['active', 'past_due']),
        nextBillingAt: LessThanOrEqual(new Date()),
      },
    });
    for (const subscription of due) {
      await this.billSubscription(subscription);
    }
    return { processed: due.length };
  }

  private async billSubscription(subscription: Subscription): Promise<void> {
    const plan = await this.plans.findOneBy({ id: subscription.planId });
    if (!plan)
      throw new NotFoundException(`plan ${subscription.planId} not found`);
    const method = await this.paymentMethods.findOneBy({
      id: subscription.paymentMethodId,
    });
    if (!method)
      throw new NotFoundException(
        `payment method ${subscription.paymentMethodId} not found`,
      );

    // idempotency key derived from subscription + period + attempt:
    // a crashed/re-run billing tick cannot double-charge the same attempt
    const idempotencyKey = `sub_${subscription.id}_${subscription.currentPeriodStart.toISOString()}_r${subscription.retryCount}`;

    const charge = await this.paymentsService.chargeSavedMethod({
      projectId: subscription.projectId,
      customerId: subscription.customerId,
      subscriptionId: subscription.id,
      amount: plan.amount,
      currency: plan.currency,
      idempotencyKey,
      method,
    });
    if (charge.outcome === 'duplicate') return;

    if (charge.outcome === 'succeeded') {
      this.advancePeriod(subscription, plan);
    } else {
      this.applyDunning(subscription, charge.failureCode);
    }
    await this.subscriptions.save(subscription);
  }

  private advancePeriod(subscription: Subscription, plan: Plan): void {
    const start = new Date();
    subscription.status = 'active';
    subscription.retryCount = 0;
    subscription.currentPeriodStart = start;
    subscription.currentPeriodEnd = this.addInterval(start, plan);
    subscription.nextBillingAt = subscription.currentPeriodEnd;
  }

  private applyDunning(
    subscription: Subscription,
    failureCode?: FailureCode,
  ): void {
    const isHardDecline =
      failureCode !== undefined && HARD_DECLINES.includes(failureCode);
    const retriesExhausted = subscription.retryCount >= RETRY_DAYS.length;

    if (isHardDecline || retriesExhausted) {
      subscription.status = 'canceled';
      subscription.canceledAt = new Date();
      subscription.nextBillingAt = null;
      this.logger.warn(
        `subscription ${subscription.id} canceled (${isHardDecline ? 'hard decline' : 'retries exhausted'})`,
      );
      return;
    }

    subscription.status = 'past_due';
    const retryInDays = RETRY_DAYS[subscription.retryCount];
    subscription.retryCount += 1;
    subscription.nextBillingAt = new Date(
      Date.now() + retryInDays * 24 * 60 * 60 * 1000,
    );
    this.logger.warn(
      `subscription ${subscription.id} past_due, retry in ${retryInDays}d`,
    );
  }

  private addInterval(from: Date, plan: Plan): Date {
    const result = new Date(from);
    if (plan.interval === 'week')
      result.setDate(result.getDate() + 7 * plan.intervalCount);
    else if (plan.interval === 'month')
      result.setMonth(result.getMonth() + plan.intervalCount);
    else result.setFullYear(result.getFullYear() + plan.intervalCount);
    return result;
  }
}
