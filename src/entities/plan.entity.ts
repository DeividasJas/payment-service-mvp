import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Project } from './project.entity';

@Entity('plans')
export class Plan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('varchar', { name: 'project_id', length: 36 })
  projectId: string;

  @ManyToOne(() => Project)
  @JoinColumn({ name: 'project_id' })
  project: Project;

  @Column('text')
  name: string;

  // minor units (cents) — money is never stored as float
  @Column('int', { name: 'amount' })
  amount: number;

  @Column('varchar', { name: 'currency', length: 3 })
  currency: string;

  @Column('varchar', { length: 8 })
  interval: 'week' | 'month' | 'year';

  @Column('int', { name: 'interval_count', default: 1 })
  intervalCount: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
