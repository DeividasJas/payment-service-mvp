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
import { Project } from './project.entity';

@Entity('customers')
@Unique(['projectId', 'externalId'])
export class Customer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('varchar', { name: 'project_id', length: 36 })
  projectId: string;

  @ManyToOne(() => Project)
  @JoinColumn({ name: 'project_id' })
  project: Project;

  // user id inside the consuming project
  @Column('varchar', { name: 'external_id', length: 128 })
  externalId: string;

  @Column('varchar', { name: 'email', length: 255, nullable: true })
  email: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
