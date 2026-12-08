import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { resolveCookieSecurity } from '../../common/constants/portal-cookies.js';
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

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  guestCount?: number;
}

export class StartGroupDto {
  @IsString()
  @MinLength(1)
  restaurantSlug!: string;

  @IsString()
  @MinLength(16)
  token!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  guestCount!: number;
}

export class JoinGroupDto {
  @IsString()
  @MinLength(1)
  restaurantSlug!: string;

  @IsString()
  @MinLength(16)
  token!: string;

  @IsString()
  @MinLength(4)
  invitationCode!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50)
  additionalGuests?: number;
}

@Public()
@Controller('public/qr-sessions')
export class QrSessionsController {
  constructor(
    private readonly service: QrSessionsService,
    private readonly configService: ConfigService,
  ) {}

  private setTableSessionCookie(res: Response, rawSessionToken: string) {
    const { secure, sameSite, domain } = resolveCookieSecurity(
      this.configService,
    );

    // Clear any legacy /api-scoped cookie so it never shadows the new path: '/' cookie
    res.clearCookie(TABLE_SESSION_COOKIE, {
      httpOnly: true,
      secure,
      sameSite,
      path: '/api',
      domain,
    });

    res.cookie(TABLE_SESSION_COOKIE, rawSessionToken, {
      httpOnly: true,
      secure,
      sameSite,
      path: '/',
      domain,
      maxAge: 4 * 60 * 60 * 1000,
    });
  }

  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('inspect')
  @HttpCode(HttpStatus.OK)
  async inspect(@Body() dto: ResolveQrDto, @Req() req: Request) {
    const existingRaw = req.cookies?.[TABLE_SESSION_COOKIE] as
      | string
      | undefined;
    return this.service.inspectQrToken(
      dto.restaurantSlug,
      dto.token,
      existingRaw,
    );
  }

  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('start-group')
  @HttpCode(HttpStatus.CREATED)
  async startGroup(
    @Body() dto: StartGroupDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.service.startSeparateGroup(
      dto.restaurantSlug,
      dto.token,
      dto.guestCount,
      req.ip,
    );
    this.setTableSessionCookie(res, result.rawSessionToken);
    return {
      resumed: false,
      session: result.session,
      invitationCode: result.invitationCode,
      invitationExpiresAt: result.invitationExpiresAt,
    };
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('join-group')
  @HttpCode(HttpStatus.OK)
  async joinGroup(
    @Body() dto: JoinGroupDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.service.joinExistingGroup(
      dto.restaurantSlug,
      dto.token,
      dto.invitationCode,
      dto.additionalGuests ?? 0,
      req.ip,
    );
    this.setTableSessionCookie(res, result.rawSessionToken);
    return {
      resumed: false,
      session: result.session,
    };
  }

  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('resolve')
  @HttpCode(HttpStatus.OK)
  async resolve(
    @Body() dto: ResolveQrDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const existingRaw = req.cookies?.[TABLE_SESSION_COOKIE] as
      | string
      | undefined;
    const result = await this.service.resolveQrToken(
      dto.restaurantSlug,
      dto.token,
      existingRaw,
      dto.guestCount ?? 1,
    );

    this.setTableSessionCookie(res, result.rawSessionToken);

    return {
      resumed: result.resumed,
      session: result.session,
      ...(result.invitationCode
        ? { invitationCode: result.invitationCode }
        : {}),
    };
  }

  @Get('current')
  async current(@Req() req: Request) {
    const session = await this.service.validateSessionFromRequest(req);
    return { session };
  }

  @Get('invitations')
  async listInvitations(@Req() req: Request) {
    const session = await this.service.validateSessionFromRequest(req);
    return this.service.listGroupInvitations(session);
  }

  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('invitations')
  @HttpCode(HttpStatus.CREATED)
  async createInvitation(@Req() req: Request) {
    const session = await this.service.validateSessionFromRequest(req);
    return this.service.createGroupInvitation(session, req.ip);
  }

  @Post('invitations/:invitationId/revoke')
  @HttpCode(HttpStatus.OK)
  async revokeInvitation(
    @Param('invitationId') invitationId: string,
    @Req() req: Request,
  ) {
    const session = await this.service.validateSessionFromRequest(req);
    return this.service.revokeGroupInvitationByCustomer(
      session,
      invitationId,
      req.ip,
    );
  }
}
