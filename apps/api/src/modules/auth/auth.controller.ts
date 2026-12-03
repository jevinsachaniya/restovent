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
import type { Request, Response } from 'express';
import {
  PORTAL_COOKIES,
  PortalType,
  resolveCookieSecurity,
  resolvePortalFromRequest,
} from '../../common/constants/portal-cookies.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '../../common/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../common/types/auth.types.js';
import { AuthService } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import {
  ConfirmPasswordResetDto,
  RequestPasswordResetDto,
} from './dto/password-reset.dto.js';
import { RegisterRestaurantDto } from './dto/register-restaurant.dto.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(
      dto,
      req.ip,
      req.headers['user-agent'],
    );
    const portal = dto.portal ?? resolvePortalFromRequest(req);
    this.setAuthCookies(res, result.accessToken, result.refreshToken, portal);
    return { user: result.user };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    let portal = resolvePortalFromRequest(req);
    let rawRefreshToken = (portal
      ? req.cookies?.[PORTAL_COOKIES[portal].refresh]
      : req.cookies?.[REFRESH_TOKEN_COOKIE]) as string | undefined;

    if (!rawRefreshToken && !portal) {
      for (const [p, pair] of Object.entries(PORTAL_COOKIES) as [
        PortalType,
        { access: string; refresh: string },
      ][]) {
        const candidate = req.cookies?.[pair.refresh] as string | undefined;
        if (candidate) {
          portal = p;
          rawRefreshToken = candidate;
          break;
        }
      }
    }

    try {
      const result = await this.authService.refresh(
        rawRefreshToken ?? '',
        req.ip,
        req.headers['user-agent'],
      );
      this.setAuthCookies(res, result.accessToken, result.refreshToken, portal);
      return { user: result.user };
    } catch (err) {
      this.clearAuthCookies(res, portal);
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user.sessionId);
    this.clearAuthCookies(res, resolvePortalFromRequest(req));
    return { success: true };
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logoutAll(user.userId);
    this.clearAuthCookies(res, resolvePortalFromRequest(req));
    return { success: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return { user };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.changePassword(user.userId, dto);
    this.clearAuthCookies(res);
    return {
      success: true,
      message: 'Password updated. Please log in again.',
    };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('password-reset/request')
  @HttpCode(HttpStatus.OK)
  async requestPasswordReset(@Body() dto: RequestPasswordResetDto) {
    return this.authService.requestPasswordReset(dto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmPasswordReset(@Body() dto: ConfirmPasswordResetDto) {
    await this.authService.confirmPasswordReset(dto);
    return { success: true, message: 'Password has been reset.' };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register-restaurant')
  async registerRestaurant(@Body() dto: RegisterRestaurantDto) {
    return this.authService.registerRestaurant(dto);
  }

  private setAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
    portal?: PortalType | null,
  ): void {
    const { secure, sameSite, domain } = resolveCookieSecurity(
      this.configService,
    );
    const accessName = portal
      ? PORTAL_COOKIES[portal].access
      : ACCESS_TOKEN_COOKIE;
    const refreshName = portal
      ? PORTAL_COOKIES[portal].refresh
      : REFRESH_TOKEN_COOKIE;

    // Clear any legacy /api-scoped access cookie so it never shadows path: '/'
    res.clearCookie(accessName, {
      httpOnly: true,
      secure,
      sameSite,
      path: '/api',
      domain,
    });

    res.cookie(accessName, accessToken, {
      httpOnly: true,
      secure,
      sameSite,
      path: '/',
      domain,
      maxAge: 15 * 60 * 1000,
    });

    res.cookie(refreshName, refreshToken, {
      httpOnly: true,
      secure,
      sameSite,
      path: '/api/auth',
      domain,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  private clearAuthCookies(res: Response, portal?: PortalType | null): void {
    const { secure, sameSite, domain } = resolveCookieSecurity(
      this.configService,
    );
    const accessName = portal
      ? PORTAL_COOKIES[portal].access
      : ACCESS_TOKEN_COOKIE;
    const refreshName = portal
      ? PORTAL_COOKIES[portal].refresh
      : REFRESH_TOKEN_COOKIE;

    res.clearCookie(accessName, {
      httpOnly: true,
      secure,
      sameSite,
      path: '/',
      domain,
    });

    res.clearCookie(refreshName, {
      httpOnly: true,
      secure,
      sameSite,
      path: '/api/auth',
      domain,
    });
  }
}
