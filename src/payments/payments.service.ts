import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Customer } from '../entities/customer.entity';
import {
  FailureCode,
  Payment,
  PaymentStatus,
} from '../entities/payment.entity';
import type { PaymentMethod } from '../entities/payment-method.entity';
import { ProjectProvider } from '../entities/project-provider.entity';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { ProviderRegistry } from '../providers/provider-registry.service';
import { CheckoutResponseDto } from './dto/checkout-response.dto';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { canTransition } from './transitions';

interface TransitionContext {
  failureCode?: FailureCode;
  providerFailureCode?: string;
  failureMessage?: string;
}

interface ChargeSavedMethodInput {
  projectId: string;
  customerId: string;
  subscriptionId: string;
  amount: number;
  currency: string;
  idempotencyKey: string;
  method: PaymentMethod;
}

export interface ChargeOutcome {
  outcome: 'succeeded' | 'failed' | 'duplicate';
  failureCode?: FailureCode;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(Customer)
    private readonly customers: Repository<Customer>,
    @InjectRepository(ProjectProvider)
    private readonly projectProviders: Repository<ProjectProvider>,
    @InjectRepository(WebhookEvent)
    private readonly webhookEvents: Repository<WebhookEvent>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly providers: ProviderRegistry,
  ) {}

  async createCheckout(
    projectId: string,
    dto: CreateCheckoutDto,
  ): Promise<CheckoutResponseDto> {
    // idempotency: same key = same operation → return the existing payment
    const existing = await this.payments.findOneBy({
      idempotencyKey: dto.idempotencyKey,
    });
    if (existing) {
      return { paymentId: existing.id, status: existing.status };
    }

    // best-effort double-payment guard — racy by nature (SELECT then act);
    // the airtight net is reconciliation + refund, not this check
    const paid = await this.payments.findOneBy({
      projectId,
      orderReference: dto.orderReference,
      status: 'succeeded',
    });
    if (paid) {
      throw new ConflictException(
        `order ${dto.orderReference} already paid (payment ${paid.id})`,
      );
    }

    const customer = await this.resolveCustomer(
      projectId,
      dto.customerExternalId,
    );
    const providerCode = await this.resolveProvider(projectId, dto.provider);

    const payment = await this.payments.save(
      this.payments.create({
        projectId,
        customerId: customer.id,
        provider: providerCode,
        amount: dto.amount,
        currency: dto.currency,
        status: 'created',
        idempotencyKey: dto.idempotencyKey,
        orderReference: dto.orderReference,
      }),
    );

    const adapter = this.providers.get(providerCode);
    const result = await adapter.initiatePayment({
      amount: dto.amount,
      currency: dto.currency,
      paymentId: payment.id,
      successUrl: dto.successUrl,
      cancelUrl: dto.cancelUrl,
    });

    payment.providerPaymentId = result.providerPaymentId;
    payment.providerData = result.raw;
    await this.payments.save(payment);

    const target: PaymentStatus =
      result.status === 'requires_action'
        ? 'requires_action'
        : result.status === 'failed'
          ? 'failed'
          : 'pending';
    await this.transition(payment.id, target, {
      failureCode: result.failureCode,
      providerFailureCode: result.providerFailureCode,
    });

    const updated = await this.getPayment(payment.id, projectId);
    return {
      paymentId: updated.id,
      status: updated.status,
      nextAction: result.redirectUrl
        ? {
            type:
              result.status === 'requires_action'
                ? 'challenge_3ds'
                : 'redirect',
            url: result.redirectUrl,
          }
        : undefined,
    };
  }

  /**
   * Charge a saved payment method (recurring billing). Owns the full payment
   * side of the operation — row creation, adapter call, status transitions —
   * so callers only learn the outcome, never payment internals.
   */
  async chargeSavedMethod(
    input: ChargeSavedMethodInput,
  ): Promise<ChargeOutcome> {
    // idempotency: caller-derived key makes a re-run of the same attempt a no-op
    const existing = await this.payments.findOneBy({
      idempotencyKey: input.idempotencyKey,
    });
    if (existing) {
      this.logger.warn(
        `saved-method charge already exists: ${input.idempotencyKey}`,
      );
      return { outcome: 'duplicate' };
    }

    const payment = await this.payments.save(
      this.payments.create({
        projectId: input.projectId,
        customerId: input.customerId,
        subscriptionId: input.subscriptionId,
        provider: input.method.provider,
        amount: input.amount,
        currency: input.currency,
        status: 'created',
        idempotencyKey: input.idempotencyKey,
      }),
    );

    const adapter = this.providers.get(input.method.provider);
    const result = await adapter.chargeSavedMethod({
      amount: input.amount,
      currency: input.currency,
      paymentId: payment.id,
      providerToken: input.method.providerToken,
    });

    payment.providerPaymentId = result.providerPaymentId;
    payment.providerData = result.raw;
    await this.payments.save(payment);

    // saved-token charges resolve synchronously in the fake adapters;
    // a webhook-confirmed PSP would leave this pending until the webhook lands
    await this.transition(payment.id, 'pending');
    const succeeded = result.status === 'succeeded';
    await this.transition(payment.id, succeeded ? 'succeeded' : 'failed', {
      failureCode: result.failureCode,
      providerFailureCode: result.providerFailureCode,
    });

    return {
      outcome: succeeded ? 'succeeded' : 'failed',
      failureCode: result.failureCode,
    };
  }

  /**
   * Single writer: every status change in the system flows through here.
   * Lock + transition map together guarantee no double-processing and no
   * out-of-order updates — either alone has a hole.
   */
  async transition(
    paymentId: string,
    to: PaymentStatus,
    context: TransitionContext = {},
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      // SELECT ... FOR UPDATE — concurrent callers (webhook retry vs cron) queue here
      const payment = await manager.findOne(Payment, {
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment)
        throw new NotFoundException(`payment ${paymentId} not found`);

      if (!canTransition(payment.status, to)) {
        // duplicate or out-of-order event — expected PSP noise, not an error
        this.logger.warn(
          `transition rejected: ${payment.status} -> ${to} (payment ${paymentId})`,
        );
        return false;
      }

      payment.status = to;
      // never wipe an already-recorded decline reason
      payment.failureCode = context.failureCode ?? payment.failureCode;
      payment.providerFailureCode =
        context.providerFailureCode ?? payment.providerFailureCode;
      payment.failureMessage = context.failureMessage ?? payment.failureMessage;
      await manager.save(payment);

      this.logger.log(`payment ${paymentId}: -> ${to}`);
      // production: enqueue outbox row here (same transaction) to notify the project
      return true;
    });
  }

  async handleProviderWebhook(
    providerCode: string,
    body: Record<string, unknown>,
    headers: Record<string, string>,
  ): Promise<{ received: true }> {
    const adapter = this.providers.get(providerCode);

    // adapter verifies signature and normalizes the PSP dialect — throws 401 on bad signature
    const event = adapter.parseWebhook(body, headers);

    // dedup layer 1: unique(provider, provider_event_id) — redelivery = conflict → ack and stop
    try {
      await this.webhookEvents.insert({
        provider: adapter.code,
        providerEventId: event.providerEventId,
        payload: event.raw as Record<string, unknown>,
      });
    } catch (e: unknown) {
      if (this.isDuplicateKeyError(e)) {
        this.logger.warn(`duplicate webhook ignored: ${event.providerEventId}`);
        return { received: true }; // ack so the PSP stops resending
      }
      throw e;
    }

    const payment = await this.payments.findOneBy({
      providerPaymentId: event.providerPaymentId,
    });
    if (!payment) {
      this.logger.warn(
        `webhook for unknown payment: ${event.providerPaymentId}`,
      );
      return { received: true };
    }

    // dedup layer 2: transition map rejects duplicates and stale out-of-order events
    await this.transition(
      payment.id,
      event.type === 'payment.succeeded' ? 'succeeded' : 'failed',
      {
        failureCode: event.failureCode,
        providerFailureCode: event.providerFailureCode,
      },
    );

    await this.webhookEvents.update(
      { provider: adapter.code, providerEventId: event.providerEventId },
      { paymentId: payment.id, processedAt: new Date() },
    );

    // always 200 even when the transition was rejected — the event was received
    // and judged; a non-2xx would make the PSP redeliver forever
    return { received: true };
  }

  async getPayment(id: string, projectId: string): Promise<Payment> {
    // scoped by projectId — one tenant's key can never read another tenant's payment
    const payment = await this.payments.findOneBy({ id, projectId });
    if (!payment) throw new NotFoundException(`payment ${id} not found`);
    return payment;
  }

  async findByOrderReference(
    projectId: string,
    orderReference: string,
  ): Promise<Payment[]> {
    return this.payments.find({
      where: { projectId, orderReference },
      order: { createdAt: 'ASC' },
    });
  }

  async findBySubscription(
    projectId: string,
    subscriptionId: string,
  ): Promise<Payment[]> {
    return this.payments.find({
      where: { projectId, subscriptionId },
      order: { createdAt: 'ASC' },
    });
  }

  // full payment history of one customer — one-time and subscription charges alike
  async findByCustomer(
    projectId: string,
    customerExternalId: string,
  ): Promise<Payment[]> {
    const customer = await this.customers.findOneBy({
      projectId,
      externalId: customerExternalId,
    });
    if (!customer) throw new NotFoundException('customer not found');
    return this.payments.find({
      where: { projectId, customerId: customer.id },
      order: { createdAt: 'ASC' },
    });
  }

  private async resolveCustomer(
    projectId: string,
    externalId: string,
  ): Promise<Customer> {
    const found = await this.customers.findOneBy({ projectId, externalId });
    if (found) return found;
    return this.customers.save(
      this.customers.create({ projectId, externalId }),
    );
  }

  /** explicit provider if requested and active; otherwise highest-priority active PSP of the project */
  private async resolveProvider(projectId: string, requested?: string) {
    const configs = await this.projectProviders.find({
      where: { projectId, isActive: true },
      order: { priority: 'ASC' },
    });
    if (configs.length === 0)
      throw new ConflictException('project has no active payment providers');

    if (requested) {
      const match = configs.find((c) => c.provider === requested);
      if (!match)
        throw new ConflictException(
          `provider ${requested} not enabled for this project`,
        );
      return match.provider;
    }
    return configs[0].provider;
  }

  private isDuplicateKeyError(e: unknown): boolean {
    return (
      typeof e === 'object' &&
      e !== null &&
      'code' in e &&
      (e as { code: string }).code === 'ER_DUP_ENTRY'
    );
  }
}
