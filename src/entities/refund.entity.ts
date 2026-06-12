import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Payment } from './payment.entity';

@Entity('refunds')
export class Refund {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('varchar', { name: 'payment_id', length: 36 })
  paymentId: string;

  @ManyToOne(() => Payment)
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;

  // minor units — partial refunds allowed
  @Column('int')
  amount: number;

  @Column('varchar', { length: 16, default: 'pending' })
  status: 'pending' | 'succeeded' | 'failed';

  @Column('varchar', {
    name: 'provider_refund_id',
    length: 128,
    nullable: true,
  })
  providerRefundId: string | null;

  @Column('text', { nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
