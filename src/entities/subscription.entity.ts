import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Customer } from './customer.entity';
import { PaymentMethod } from './payment-method.entity';
import { Plan } from './plan.entity';
import { Project } from './project.entity';

export type SubscriptionStatus = 'active' | 'past_due' | 'canceled';

@Entity('subscriptions')
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('varchar', { name: 'project_id', length: 36 })
  projectId: string;

  @ManyToOne(() => Project)
  @JoinColumn({ name: 'project_id' })
  project: Project;

  @Column('varchar', { name: 'customer_id', length: 36 })
  customerId: string;

  @ManyToOne(() => Customer)
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @Column('varchar', { name: 'plan_id', length: 36 })
  planId: string;

  @ManyToOne(() => Plan)
  @JoinColumn({ name: 'plan_id' })
  plan: Plan;

  @Column('varchar', { name: 'payment_method_id', length: 36 })
  paymentMethodId: string;

  @ManyToOne(() => PaymentMethod)
  @JoinColumn({ name: 'payment_method_id' })
  paymentMethod: PaymentMethod;

  // unique — same key twice = same operation, double subscription impossible
  @Column('varchar', { name: 'idempotency_key', length: 128, unique: true })
  idempotencyKey: string;

  @Column('varchar', { length: 16, default: 'active' })
  status: SubscriptionStatus;

  @Column('datetime', { name: 'current_period_start' })
  currentPeriodStart: Date;

  @Column('datetime', { name: 'current_period_end' })
  currentPeriodEnd: Date;

  // billing cron scans this column — indexed
  @Index()
  @Column('datetime', { name: 'next_billing_at', nullable: true })
  nextBillingAt: Date | null;

  // failed attempts in current dunning cycle
  @Column('int', { name: 'retry_count', default: 0 })
  retryCount: number;

  // NOT @DeleteDateColumn — canceled is a business state, row must stay visible
  @Column('datetime', { name: 'canceled_at', nullable: true })
  canceledAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
