import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { Repository } from 'typeorm';
import { Customer } from '../entities/customer.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { Plan } from '../entities/plan.entity';
import { ProjectProvider } from '../entities/project-provider.entity';
import { Project } from '../entities/project.entity';

/** Demo data so the service is exercisable immediately after start. */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(ProjectProvider)
    private readonly projectProviders: Repository<ProjectProvider>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(Customer)
    private readonly customers: Repository<Customer>,
    @InjectRepository(PaymentMethod)
    private readonly paymentMethods: Repository<PaymentMethod>,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const existing = await this.projects.findOneBy({ name: 'demo-project' });
    if (existing) return;

    const apiKey = this.config.getOrThrow<string>('DEMO_API_KEY');
    const project = await this.projects.save(
      this.projects.create({
        name: 'demo-project',
        apiKeyHash: createHash('sha256').update(apiKey).digest('hex'),
      }),
    );

    // this project's checkout offers both PSPs; fake_a is the default route
    await this.projectProviders.save([
      this.projectProviders.create({
        projectId: project.id,
        provider: 'fake_a',
        priority: 0,
      }),
      this.projectProviders.create({
        projectId: project.id,
        provider: 'fake_b',
        priority: 1,
      }),
    ]);

    const plans = await this.plans.save([
      this.plans.create({
        projectId: project.id,
        name: 'pro-monthly',
        amount: 999, // 9.99 in minor units
        currency: 'EUR',
        interval: 'month',
      }),
      this.plans.create({
        projectId: project.id,
        name: 'pro-yearly',
        amount: 9990, // 99.90 in minor units
        currency: 'EUR',
        interval: 'year',
      }),
      this.plans.create({
        projectId: project.id,
        name: 'pro-weekly',
        amount: 299, // 2.99 in minor units
        currency: 'EUR',
        interval: 'week',
      }),
    ]);

    const customer = await this.customers.save(
      this.customers.create({
        projectId: project.id,
        externalId: 'user-1',
        email: 'user1@example.com',
      }),
    );

    await this.paymentMethods.save([
      this.paymentMethods.create({
        customerId: customer.id,
        provider: 'fake_a',
        providerToken: 'tok_good',
        type: 'card',
        last4: '4242',
        isDefault: true,
      }),
      this.paymentMethods.create({
        customerId: customer.id,
        provider: 'fake_a',
        providerToken: 'tok_fail',
        type: 'card',
        last4: '0341',
        isDefault: false,
      }),
    ]);

    this.logger.log(
      `seeded demo project ${project.id}, plan: ${plans.map((p) => p.name).join(', ')}, customer ${customer.id}`,
    );
  }
}
