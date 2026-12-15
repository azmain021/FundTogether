import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { DocumentReviewDecision } from '../../common/enums';

export class ReviewDocumentDto {
  @IsEnum(DocumentReviewDecision)
  decision: DocumentReviewDecision;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
