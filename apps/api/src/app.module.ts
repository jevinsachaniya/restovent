import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CsrfGuard } from './common/guards/csrf.guard.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from './common/guards/permissions.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { SubscriptionGuard } from './common/guards/subscription.guard.js';
import { TenantGuard } from './common/guards/tenant.guard.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AuditLogModule } from './modules/audit-logs/audit-log.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { BranchesModule } from './modules/branches/branches.module.js';
import { CategoriesModule } from './modules/categories/categories.module.js';
import { KitchenModule } from './modules/kitchen/kitchen.module.js';
import { MenuModule } from './modules/menu/menu.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PortalsModule } from './modules/portals/portals.module.js';
import { PublicMenuModule } from './modules/public-menu/public-menu.module.js';
import { QrSessionsModule } from './modules/qr-sessions/qr-sessions.module.js';
import { RbacModule } from './modules/rbac/rbac.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { RestaurantsModule } from './modules/restaurants/restaurants.module.js';
import { StaffModule } from './modules/staff/staff.module.js';
import { StorageModule } from './modules/storage/storage.module.js';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module.js';
import { SuperAdminModule } from './modules/super-admin/super-admin.module.js';
import { SupportTicketsModule } from './modules/support-tickets/support-tickets.module.js';
import { TablesModule } from './modules/tables/tables.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 120,
      },
    ]),
    PrismaModule,
    AuditLogModule,
    RbacModule,
    AuthModule,
    PortalsModule,
    SuperAdminModule,
    SupportTicketsModule,
    RestaurantsModule,
    BranchesModule,
    StaffModule,
    CategoriesModule,
    MenuModule,
    NotificationsModule,
    StorageModule,
    PublicMenuModule,
    TablesModule,
    QrSessionsModule,
    RealtimeModule,
    OrdersModule,
    KitchenModule,
    BillingModule,
    ReportsModule,
    SubscriptionsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SubscriptionGuard,
    },
  ],
})
export class AppModule {}
