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

export type ProviderCode = 'fake_a' | 'fake_b';

@Entity('project_providers')
@Unique(['projectId', 'provider'])
export class ProjectProvider {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('varchar', { name: 'project_id', length: 36 })
  projectId: string;

  @ManyToOne(() => Project)
  @JoinColumn({ name: 'project_id' })
  project: Project;

  @Column('varchar', { length: 32 })
  provider: ProviderCode;

  // MVP: plain JSON. Production: encrypted at rest.
  @Column('json', { nullable: true })
  credentials: Record<string, string> | null;

  @Column('boolean', { name: 'is_active', default: true })
  isActive: boolean;

  @Column('int', { default: 0 })
  priority: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
