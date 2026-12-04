import { PaymentMethod, TaxType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class CreateTaxConfigDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsEnum(TaxType)
  type!: TaxType;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate!: number;

  @IsOptional()
  @IsBoolean()
  isInclusive?: boolean;

  @IsOptional()
  @IsBoolean()
  isServiceFee?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateTaxConfigDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsEnum(TaxType)
  type?: TaxType;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  rate?: number;

  @IsOptional()
  @IsBoolean()
  isInclusive?: boolean;

  @IsOptional()
  @IsBoolean()
  isServiceFee?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBillingSettingsDto {
  @IsOptional()
  @IsBoolean()
  discountAllowed?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  maxDiscountPercent?: number;

  @IsOptional()
  @IsString()
  upiId?: string;

  @IsOptional()
  @IsString()
  upiPayeeName?: string;

  @IsOptional()
  @IsBoolean()
  enableOnlineQrPayment?: boolean;
}

export class GenerateBillDto {
  @IsString()
  @MinLength(8)
  idempotencyKey!: string;

  @IsOptional()
  @IsIn(['PERCENTAGE', 'FIXED'])
  discountType?: 'PERCENTAGE' | 'FIXED';

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountValue?: number;

  @IsOptional()
  @IsString()
  discountReason?: string;
}

export class RecordBillPaymentDto {
  @IsString()
  @MinLength(8)
  idempotencyKey!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Payment amount must be greater than 0' })
  amount!: number;

  @IsIn([
    PaymentMethod.CASH,
    PaymentMethod.UPI,
    PaymentMethod.CARD,
    PaymentMethod.OTHER,
  ])
  method!: 'CASH' | 'UPI' | 'CARD' | 'OTHER';

  @IsOptional()
  @IsString()
  referenceNote?: string;
}

export class CustomerTestPayDto {
  @IsString()
  @MinLength(8)
  idempotencyKey!: string;

  @IsIn([
    PaymentMethod.UPI,
    PaymentMethod.NET_BANKING,
    PaymentMethod.CARD,
    PaymentMethod.ONLINE,
    PaymentMethod.OTHER,
  ])
  method!: 'UPI' | 'NET_BANKING' | 'CARD' | 'ONLINE' | 'OTHER';

  @IsOptional()
  @IsString()
  referenceNote?: string;
}
