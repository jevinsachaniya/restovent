import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditLogService } from '../audit-logs/audit-log.service.js';
import { CreateBranchDto, UpdateBranchDto } from './dto/branches.dto.js';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  async list(restaurantId: string) {
    return this.prisma.branch.findMany({
      where: { restaurantId },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      include: {
        _count: {
          select: { restaurantUsers: true },
        },
      },
    });
  }

  async create(
    restaurantId: string,
    dto: CreateBranchDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const normalizedCode = dto.code.trim().toUpperCase();
    const existing = await this.prisma.branch.findUnique({
      where: {
        restaurantId_code: {
          restaurantId,
          code: normalizedCode,
        },
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        `Branch code "${normalizedCode}" already exists for this restaurant`,
      );
    }

    const branch = await this.prisma.branch.create({
      data: {
        restaurantId,
        name: dto.name.trim(),
        code: normalizedCode,
        address: dto.address?.trim() ?? null,
        phone: dto.phone?.trim() ?? null,
        isActive: dto.isActive ?? true,
        isPrimary: false,
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'BRANCH_CREATED',
      entityType: 'Branch',
      entityId: branch.id,
      afterState: {
        name: branch.name,
        code: branch.code,
        isActive: branch.isActive,
      },
      ipAddress,
    });

    return branch;
  }

  async getById(restaurantId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, restaurantId },
      include: {
        restaurantUsers: {
          select: {
            id: true,
            isActive: true,
            user: {
              select: {
                id: true,
                email: true,
                fullName: true,
                phone: true,
                isActive: true,
              },
            },
          },
        },
      },
    });

    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    return branch;
  }

  async update(
    restaurantId: string,
    branchId: string,
    dto: UpdateBranchDto,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.branch.findFirst({
      where: { id: branchId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Branch not found');
    }

    const nextCode =
      dto.code !== undefined ? dto.code.trim().toUpperCase() : undefined;
    if (nextCode && nextCode !== existing.code) {
      const conflict = await this.prisma.branch.findUnique({
        where: {
          restaurantId_code: {
            restaurantId,
            code: nextCode,
          },
        },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictException(
          `Branch code "${nextCode}" already exists for this restaurant`,
        );
      }
    }

    const updated = await this.prisma.branch.update({
      where: { id: branchId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(nextCode !== undefined ? { code: nextCode } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: 'BRANCH_UPDATED',
      entityType: 'Branch',
      entityId: branchId,
      beforeState: {
        name: existing.name,
        code: existing.code,
        isActive: existing.isActive,
      },
      afterState: {
        name: updated.name,
        code: updated.code,
        isActive: updated.isActive,
      },
      ipAddress,
    });

    return updated;
  }

  async setActive(
    restaurantId: string,
    branchId: string,
    isActive: boolean,
    actorUserId: string,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.branch.findFirst({
      where: { id: branchId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Branch not found');
    }

    const updated = await this.prisma.branch.update({
      where: { id: branchId },
      data: { isActive },
    });

    await this.auditLog.log({
      restaurantId,
      actorUserId,
      action: isActive ? 'BRANCH_ACTIVATED' : 'BRANCH_DEACTIVATED',
      entityType: 'Branch',
      entityId: branchId,
      beforeState: { isActive: existing.isActive },
      afterState: { isActive: updated.isActive },
      ipAddress,
    });

    return updated;
  }
}
