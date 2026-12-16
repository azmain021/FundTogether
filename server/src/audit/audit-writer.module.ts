import { Module } from '@nestjs/common';
import { FeatureModelsModule } from '../database/feature-models.module';
import { AuditWriter } from './audit-writer.service';

@Module({
  imports: [FeatureModelsModule],
  providers: [AuditWriter],
  exports: [AuditWriter],
})
export class AuditWriterModule {}
