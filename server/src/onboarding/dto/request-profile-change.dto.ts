import { OmitType, PartialType, PickType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { IsMongoId, IsObject, ValidateIf, ValidateNested } from 'class-validator';
import { CreateBusinessDto } from '../../businesses/dto/create-business.dto';
import { UpdateBusinessDto } from '../../businesses/dto/update-business.dto';
import { LOCKED_AFTER_SUBMISSION, PROFILE_REVIEW_FIELDS } from '../../businesses/businesses.service';

class EditableProfileDto extends OmitType(UpdateBusinessDto, [...LOCKED_AFTER_SUBMISSION, ...PROFILE_REVIEW_FIELDS]) {}

export class RequestProfileChangeDto extends PartialType(
  PickType(CreateBusinessDto, PROFILE_REVIEW_FIELDS),
  { skipNullProperties: false },
) {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsMongoId()
  replacesId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => EditableProfileDto)
  profileUpdates?: EditableProfileDto;
}
