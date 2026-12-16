import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FeatureModelsModule } from '../database/feature-models.module';
import { AuditController } from './audit.controller';
import { AuditReader } from './audit-reader.service';

@Module({
  imports: [AuthModule, FeatureModelsModule],
  controllers: [AuditController],
  providers: [AuditReader],
})
export class AuditModule {}
