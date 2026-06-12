import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Payment } from './payment.entity';
import { type ProviderCode } from './project-provider.entity';

@Entity('webhook_events')
// dedup at DB level: PSP redelivery of the same event violates this constraint
@Unique(['provider', 'providerEventId'])
export class WebhookEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('varchar', { length: 32 })
  provider: ProviderCode;

  @Column('varchar', { name: 'provider_event_id', length: 128 })
  providerEventId: string;

  @Column('varchar', { name: 'payment_id', length: 36, nullable: true })
  paymentId: string | null;

  @ManyToOne(() => Payment, { nullable: true })
  @JoinColumn({ name: 'payment_id' })
  payment: Payment | null;

  // raw webhook body — audit evidence
  @Column('json', { nullable: true })
  payload: unknown;

  @Column('datetime', { name: 'processed_at', nullable: true })
  processedAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
