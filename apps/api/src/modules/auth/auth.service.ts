import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { RestaurantStatus, UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AccessTokenPayload, AuthenticatedUser } from '../../common/types/auth.types.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RoleName } from '../rbac/rbac.constants.js';
import { RbacService } from '../rbac/rbac.service.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import {
  ConfirmPasswordResetDto,
  RequestPasswordResetDto,
} from './dto/password-reset.dto.js';
import { RegisterRestaurantDto } from './dto/register-restaurant.dto.js';

interface FailureRecord {
  count: number;
  firstAttemptAt: number;
  lockedUntil: number | null;
}

const MAX_FAILED_ATTEMPTS = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly failedAttempts = new Map<string, FailureRecord>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly rbacService: RbacService,
    private readonly subscriptionsService: SubscriptionsService,
  ) {}

  async login(
    dto: LoginDto,
    ipAddress: string | undefined,
    userAgent: string | undefined,
  ): Promise<{
    user: Omit<AuthenticatedUser, 'sessionId'>;
    accessToken: string;
    refreshToken: string;
  }> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const attemptKey = `${normalizedEmail}:${ipAddress ?? 'unknown'}`;
    this.assertNotLockedOut(attemptKey);

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !user.isActive) {
      this.recordFailure(attemptKey);
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await argon2.verify(user.passwordHash, dto.password);
    if (!passwordValid) {
      this.recordFailure(attemptKey);
      throw new UnauthorizedException('Invalid email or password');
    }

    let restaurantId: string | null = null;
    let branchId: string | null = null;

    if (user.scope === UserScope.RESTAURANT_STAFF) {
      const membership = await this.prisma.restaurantUser.findFirst({
        where: { userId: user.id, isActive: true },
        include: {
          restaurant: { select: { id: true, status: true } },
        },
      });

      if (!membership || membership.restaurant.status === RestaurantStatus.SUSPENDED) {
        this.recordFailure(attemptKey);
        throw new UnauthorizedException('Invalid email or password');
      }

      restaurantId = membership.restaurantId;
      branchId = membership.branchId;
    }

    const authz = await this.rbacService.getUserAuthorizationContext(
      user.id,
      restaurantId,
    );

    if (dto.portal) {
      const requiredRole =
        dto.portal === 'super-admin'
          ? RoleName.SUPER_ADMIN
          : dto.portal === 'manager'
            ? RoleName.RESTAURANT_MANAGER
            : RoleName.KITCHEN_STAFF;

      if (!authz.roles.includes(requiredRole)) {
        this.recordFailure(attemptKey);
        throw new UnauthorizedException('Invalid email or password');
      }
    }

    this.failedAttempts.delete(attemptKey);

    const rawRefreshToken = this.generateRandomToken();
    const refreshTokenHash = this.hashToken(rawRefreshToken);
    const familyId = randomUUID();

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        familyId,
        refreshTokenHash,
        userAgent: userAgent?.slice(0, 255) ?? null,
        ipAddress: ipAddress?.slice(0, 45) ?? null,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = await this.signAccessToken({
      sub: user.id,
      sid: session.id,
      scope: user.scope,
      restaurantId,
      branchId,
    });

    return {
      user: {
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        scope: user.scope,
        roles: authz.roles,
        permissions: authz.permissions,
        restaurantId,
        branchId,
      },
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  async refresh(
    rawRefreshToken: string,
    ipAddress: string | undefined,
    userAgent: string | undefined,
  ): Promise<{
    user: Omit<AuthenticatedUser, 'sessionId'>;
    accessToken: string;
    refreshToken: string;
  }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const existingSession = await this.prisma.authSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (!existingSession) {
      throw new UnauthorizedException('Invalid refresh session');
    }

    // Reuse detection: if a revoked/rotated token is presented again, revoke the entire family
    if (existingSession.revokedAt !== null) {
      await this.prisma.authSession.updateMany({
        where: { familyId: existingSession.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      this.logger.warn(
        `Refresh token reuse detected for userId=${existingSession.userId}, familyId=${existingSession.familyId}`,
      );
      throw new UnauthorizedException('Session compromised; please log in again');
    }

    if (existingSession.expiresAt <= new Date()) {
      await this.prisma.authSession.update({
        where: { id: existingSession.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh session expired');
    }

    const user = existingSession.user;
    if (!user.isActive) {
      await this.logoutAll(user.id);
      throw new UnauthorizedException('Account is inactive');
    }

    let restaurantId: string | null = null;
    let branchId: string | null = null;

    if (user.scope === UserScope.RESTAURANT_STAFF) {
      const membership = await this.prisma.restaurantUser.findFirst({
        where: { userId: user.id, isActive: true },
        include: { restaurant: { select: { status: true } } },
      });
      if (!membership || membership.restaurant.status === RestaurantStatus.SUSPENDED) {
        await this.logoutAll(user.id);
        throw new UnauthorizedException('Restaurant membership inactive');
      }
      restaurantId = membership.restaurantId;
      branchId = membership.branchId;
    }

    const nextRawRefreshToken = this.generateRandomToken();
    const nextRefreshTokenHash = this.hashToken(nextRawRefreshToken);

    const nextSession = await this.prisma.$transaction(async (tx) => {
      const created = await tx.authSession.create({
        data: {
          userId: user.id,
          familyId: existingSession.familyId,
          refreshTokenHash: nextRefreshTokenHash,
          userAgent: userAgent?.slice(0, 255) ?? null,
          ipAddress: ipAddress?.slice(0, 45) ?? null,
          expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
        },
      });

      await tx.authSession.update({
        where: { id: existingSession.id },
        data: {
          revokedAt: new Date(),
          replacedBySessionId: created.id,
        },
      });

      return created;
    });

    const authz = await this.rbacService.getUserAuthorizationContext(
      user.id,
      restaurantId,
    );

    const accessToken = await this.signAccessToken({
      sub: user.id,
      sid: nextSession.id,
      scope: user.scope,
      restaurantId,
      branchId,
    });

    return {
      user: {
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        scope: user.scope,
        roles: authz.roles,
        permissions: authz.permissions,
        restaurantId,
        branchId,
      },
      accessToken,
      refreshToken: nextRawRefreshToken,
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async logoutAll(userId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found');
    }

    const valid = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const nextHash = await argon2.hash(dto.newPassword, {
      type: argon2.argon2id,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: nextHash },
      });

      await tx.authSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  }

  async requestPasswordReset(dto: RequestPasswordResetDto): Promise<{
    message: string;
    emailDeliveryConfigured: boolean;
  }> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, isActive: true },
    });

    if (user && user.isActive) {
      const rawToken = this.generateRandomToken(32);
      const tokenHash = this.hashToken(rawToken);

      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
        },
      });

      // Email provider not yet integrated; token is stored hashed server-side.
      this.logger.log(
        `Password reset token issued for userId=${user.id} (email delivery not configured)`,
      );
    }

    return {
      message:
        'If an active account exists for that email, a password reset request has been recorded.',
      emailDeliveryConfigured: false,
    };
  }

  async confirmPasswordReset(dto: ConfirmPasswordResetDto): Promise<void> {
    const tokenHash = this.hashToken(dto.token);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, isActive: true } } },
    });

    if (
      !record ||
      record.usedAt !== null ||
      record.expiresAt <= new Date() ||
      !record.user.isActive
    ) {
      throw new UnauthorizedException('Invalid or expired password reset token');
    }

    const newHash = await argon2.hash(dto.newPassword, {
      type: argon2.argon2id,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: newHash },
      });

      await tx.authSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  }

  async registerRestaurant(dto: RegisterRestaurantDto): Promise<{
    restaurantId: string;
    branchId: string;
    userId: string;
    assignedRole: string;
  }> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    await this.rbacService.ensureSystemRolesAndPermissions();
    const managerRole = await this.prisma.role.findUniqueOrThrow({
      where: { name: RoleName.RESTAURANT_MANAGER },
    });

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });
    const slug = `${this.slugify(dto.restaurantName)}-${randomBytes(3).toString('hex')}`;

    const created = await this.prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          name: dto.restaurantName.trim(),
          slug,
          email: normalizedEmail,
          phone: dto.phone.trim(),
          city: dto.city?.trim() ?? null,
          status: RestaurantStatus.ACTIVE,
        },
      });

      const branch = await tx.branch.create({
        data: {
          restaurantId: restaurant.id,
          name: 'Main Branch',
          code: 'MAIN',
          isPrimary: true,
          isActive: true,
        },
      });

      // Public registration is strictly locked to RESTAURANT_STAFF + RESTAURANT_MANAGER
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          fullName: dto.managerName.trim(),
          phone: dto.phone.trim(),
          scope: UserScope.RESTAURANT_STAFF,
          isActive: true,
        },
      });

      await tx.restaurantUser.create({
        data: {
          restaurantId: restaurant.id,
          branchId: branch.id,
          userId: user.id,
          isActive: true,
        },
      });

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: managerRole.id,
          restaurantId: restaurant.id,
        },
      });

      return {
        restaurantId: restaurant.id,
        branchId: branch.id,
        userId: user.id,
        assignedRole: RoleName.RESTAURANT_MANAGER,
      };
    });

    await this.subscriptionsService.createTrialForRestaurant(
      created.restaurantId,
    );

    return created;
  }

  private async signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: '15m',
      issuer: 'restovent-api',
      audience: 'restovent-web',
    });
  }

  private generateRandomToken(byteLength = 48): string {
    return randomBytes(byteLength).toString('hex');
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private slugify(value: string): string {
    return (
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'restaurant'
    );
  }

  private assertNotLockedOut(attemptKey: string): void {
    const rec = this.failedAttempts.get(attemptKey);
    if (!rec) return;
    const now = Date.now();
    if (rec.lockedUntil && rec.lockedUntil > now) {
      throw new HttpException(
        'Too many failed login attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (now - rec.firstAttemptAt > FAILURE_WINDOW_MS) {
      this.failedAttempts.delete(attemptKey);
    }
  }

  private recordFailure(attemptKey: string): void {
    const now = Date.now();
    const existing = this.failedAttempts.get(attemptKey);
    if (!existing || now - existing.firstAttemptAt > FAILURE_WINDOW_MS) {
      this.failedAttempts.set(attemptKey, {
        count: 1,
        firstAttemptAt: now,
        lockedUntil: null,
      });
      return;
    }

    const nextCount = existing.count + 1;
    this.failedAttempts.set(attemptKey, {
      count: nextCount,
      firstAttemptAt: existing.firstAttemptAt,
      lockedUntil:
        nextCount >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_DURATION_MS : null,
    });
  }
}
