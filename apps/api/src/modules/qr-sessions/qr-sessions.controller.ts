import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { IsString, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import {
  QrSessionsService,
  TABLE_SESSION_COOKIE,
} from './qr-sessions.service.js';

export class ResolveQrDto {
  @IsString()
  @MinLength(1)
  restaurantSlug!: string;

  @IsString()
  @MinLength(16)
  token!: string;
}

@Public()
@Controller('public/qr-sessions')
export class QrSessionsController {
  constructor(
    private readonly service: QrSessionsService,
    private readonly configService: ConfigService,
  ) {}

  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('resolve')
  @HttpCode(HttpStatus.OK)
  async resolve(
    @Body() dto: ResolveQrDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.service.resolveQrToken(
      dto.restaurantSlug,
      dto.token,
    );

    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    const domain = this.configService.get<string>('COOKIE_DOMAIN') || undefined;

    res.cookie(TABLE_SESSION_COOKIE, result.rawSessionToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/api',
      domain,
      maxAge: 4 * 60 * 60 * 1000,
    });

    return {
      resumed: result.resumed,
      session: result.session,
    };
  }

  @Get('current')
  async current(@Req() req: Request) {
    const session = await this.service.validateSessionFromRequest(req);
    return { session };
  }
}
