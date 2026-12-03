import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class StartPreparationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Estimated preparation time must be at least 1 minute' })
  @Max(240, { message: 'Estimated preparation time cannot exceed 240 minutes' })
  estimatedPrepMinutes?: number;
}

export class UpdateEtaDto {
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Estimated preparation time must be at least 1 minute' })
  @Max(240, { message: 'Estimated preparation time cannot exceed 240 minutes' })
  estimatedPrepMinutes!: number;
}
