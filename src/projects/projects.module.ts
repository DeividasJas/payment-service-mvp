import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from '../entities/customer.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { Plan } from '../entities/plan.entity';
import { ProjectProvider } from '../entities/project-provider.entity';
import { Project } from '../entities/project.entity';
import { ApiKeyGuard } from './api-key.guard';
import { SeedService } from './seed.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Project,
      ProjectProvider,
      Plan,
      Customer,
      PaymentMethod,
    ]),
  ],
  providers: [ApiKeyGuard, SeedService],
  exports: [ApiKeyGuard, TypeOrmModule],
})
export class ProjectsModule {}
