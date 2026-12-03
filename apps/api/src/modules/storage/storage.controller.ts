import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsString, Min } from 'class-validator';
import type { Request } from 'express';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RequireTenantScope } from '../../common/decorators/tenant-scope.decorator.js';
import { PermissionCode, RoleName } from '../rbac/rbac.constants.js';
import { StorageService } from './storage.service.js';

export class PresignMenuImageDto {
  @IsString()
  mimeType!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  fileSizeBytes!: number;
}

@Roles(RoleName.RESTAURANT_MANAGER)
@Permissions(PermissionCode.MENU_MANAGE)
@RequireTenantScope()
@Controller('manager/menu/storage')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Get('status')
  getStatus() {
    return this.storageService.getStatus();
  }

  @Post('presign')
  presign(
    @Body() dto: PresignMenuImageDto,
    @Req()
    req: Request & { tenantContext?: { restaurantId: string } },
  ) {
    return this.storageService.createMenuImageUploadUrl(
      req.tenantContext!.restaurantId,
      dto.mimeType,
      dto.fileSizeBytes,
    );
  }
}
