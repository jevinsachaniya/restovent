import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class RegisterRestaurantDto {
  @IsString()
  @MinLength(2)
  restaurantName!: string;

  @IsString()
  @MinLength(2)
  managerName!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(7)
  phone!: string;

  @IsOptional()
  @IsString()
  city?: string;
}
