import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DevController } from './dev/dev.controller';
import { PaymentsModule } from './payments/payments.module';
import { ProjectsModule } from './projects/projects.module';
import { ProvidersModule } from './providers/providers.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.get('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 3307),
        username: config.get('DB_USER', 'payments'),
        password: config.get('DB_PASSWORD', 'payments'),
        database: config.get('DB_NAME', 'payments'),
        autoLoadEntities: true,
        // MVP convenience — production uses generated migrations instead
        synchronize: true,
      }),
    }),
    ProjectsModule,
    ProvidersModule,
    PaymentsModule,
    SubscriptionsModule,
  ],
  controllers: [AppController, DevController],
  providers: [AppService],
})
export class AppModule {}
