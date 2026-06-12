import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { Request } from 'express';
import { Repository } from 'typeorm';
import { Project } from '../entities/project.entity';

// projectId is derived from the API key — never trusted from the request body
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { projectId?: string }>();
    const apiKey = request.headers['x-api-key'];
    if (typeof apiKey !== 'string' || apiKey.length === 0) {
      throw new UnauthorizedException('missing x-api-key header');
    }

    const hash = createHash('sha256').update(apiKey).digest('hex');
    const project = await this.projects.findOneBy({ apiKeyHash: hash });
    if (!project) throw new UnauthorizedException('invalid API key');

    request.projectId = project.id;
    return true;
  }
}
