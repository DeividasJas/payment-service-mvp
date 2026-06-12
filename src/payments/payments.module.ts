import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from '../entities/customer.entity';
import { Payment } from '../entities/payment.entity';
import { ProjectProvider } from '../entities/project-provider.entity';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { ProjectsModule } from '../projects/projects.module';
import { ProvidersModule } from '../providers/providers.module';
import { CheckoutsController } from './checkouts.controller';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { WebhooksController } from './webhooks.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Payment,
      Customer,
      ProjectProvider,
      WebhookEvent,
    ]),
    ProvidersModule,
    ProjectsModule,
  ],
  providers: [PaymentsService],
  controllers: [CheckoutsController, PaymentsController, WebhooksController],
  exports: [PaymentsService],
})
export class PaymentsModule {}
