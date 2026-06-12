import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Customer } from './customer.entity';
import type { ProviderCode } from './project-provider.entity';

@Entity('payment_methods')
export class PaymentMethod {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('varchar', { name: 'customer_id', length: 36 })
  customerId: string;

  @ManyToOne(() => Customer)
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @Column('varchar', { length: 32 })
  provider: ProviderCode;

  // PSP token standing in for the card — raw card data never stored (PCI)
  @Column('text', { name: 'provider_token' })
  providerToken: string;

  @Column('varchar', { length: 16 })
  type: 'card' | 'wallet' | 'bank';

  @Column('varchar', { length: 4, nullable: true })
  last4: string | null;

  @Column('date', { name: 'expires_at', nullable: true })
  expiresAt: string | null;

  @Column('boolean', { name: 'is_default', default: false })
  isDefault: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
