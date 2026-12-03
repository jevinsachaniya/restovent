import { PaymentMethod, PaymentStatus, SubscriptionStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class CreatePlanDto {
  @IsString()
  @MinLength(2)
  code!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceInr!: number;

  @IsOptional()
  @IsString()
  currency?: string = 'INR';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  billingDays?: number = 30;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  trialDays?: number = 7;

  @IsOptional()
  @IsObject()
  features?: Record<string, unknown>;
}

export class UpdatePlanDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceInr?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  billingDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  trialDays?: number;

  @IsOptional()
  @IsObject()
  features?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListSubscriptionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(SubscriptionStatus)
  status?: SubscriptionStatus;
}

export class CreateSubscriptionDto {
  @IsString()
  @MinLength(1)
  restaurantId!: string;

  @IsOptional()
  @IsString()
  planCode?: string = 'GROWTH_MONTHLY';
}

export class AdjustSubscriptionDto {
  @IsString()
  @MinLength(5, {
    message: 'Adjustment reason of at least 5 characters is required',
  })
  reason!: string;

  @IsOptional()
  @IsEnum(SubscriptionStatus)
  status?: SubscriptionStatus;

  @IsOptional()
  @IsString()
  planId?: string;

  @IsOptional()
  @IsDateString()
  trialEndsAt?: string;

  @IsOptional()
  @IsDateString()
  currentPeriodEnd?: string;
}

export class SubscriptionActionReasonDto {
  @IsString()
  @MinLength(5, {
    message: 'A reason of at least 5 characters is required',
  })
  reason!: string;
}

export class InitiateRenewalDto {
  @IsString()
  @MinLength(8)
  idempotencyKey!: string;

  @IsIn([
    PaymentMethod.UPI,
    PaymentMethod.CARD,
    PaymentMethod.NET_BANKING,
    PaymentMethod.CASH,
    PaymentMethod.BANK_TRANSFER,
    PaymentMethod.OTHER,
  ])
  paymentMethod!:
    | 'UPI'
    | 'CARD'
    | 'NET_BANKING'
    | 'CASH'
    | 'BANK_TRANSFER'
    | 'OTHER';

  @IsOptional()
  @IsString()
  paymentReference?: string;
}

export class RecordManualSubscriptionPaymentDto {
  @IsString()
  @MinLength(8)
  idempotencyKey!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amountInr!: number;

  @IsIn([
    PaymentMethod.UPI,
    PaymentMethod.CARD,
    PaymentMethod.NET_BANKING,
    PaymentMethod.CASH,
    PaymentMethod.BANK_TRANSFER,
    PaymentMethod.OTHER,
  ])
  paymentMethod!:
    | 'UPI'
    | 'CARD'
    | 'NET_BANKING'
    | 'CASH'
    | 'BANK_TRANSFER'
    | 'OTHER';

  @IsOptional()
  @IsString()
  paymentReference?: string;

  @IsString()
  @MinLength(5)
  verificationNote!: string;
}

export class VerifySubscriptionPaymentDto {
  @IsIn([PaymentStatus.SUCCESS, PaymentStatus.FAILED])
  status!: 'SUCCESS' | 'FAILED';

  @IsString()
  @MinLength(3)
  verificationNote!: string;
}

export class ListSubscriptionPaymentsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsEnum(PaymentStatus)
  status?: PaymentStatus;

  @IsOptional()
  @IsString()
  search?: string;
}
