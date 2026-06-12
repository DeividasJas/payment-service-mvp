import { Module } from '@nestjs/common';
import { FakeProviderA } from './fake-provider-a.adapter';
import { FakeProviderB } from './fake-provider-b.adapter';
import { ProviderRegistry } from './provider-registry.service';

@Module({
  providers: [FakeProviderA, FakeProviderB, ProviderRegistry],
  exports: [ProviderRegistry],
})
export class ProvidersModule {}
