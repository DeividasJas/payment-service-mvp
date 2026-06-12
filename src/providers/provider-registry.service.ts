import { Injectable, NotFoundException } from '@nestjs/common';
import { ProviderCode } from '../entities/project-provider.entity';
import { FakeProviderA } from './fake-provider-a.adapter';
import { FakeProviderB } from './fake-provider-b.adapter';
import { PaymentProvider } from './payment-provider.interface';

@Injectable()
export class ProviderRegistry {
  private readonly adapters: Map<ProviderCode, PaymentProvider>;

  constructor(fakeA: FakeProviderA, fakeB: FakeProviderB) {
    this.adapters = new Map<ProviderCode, PaymentProvider>([
      [fakeA.code, fakeA],
      [fakeB.code, fakeB],
    ]);
  }

  get(code: string): PaymentProvider {
    const adapter = this.adapters.get(code as ProviderCode);
    if (!adapter) throw new NotFoundException(`unknown provider: ${code}`);
    return adapter;
  }
}
