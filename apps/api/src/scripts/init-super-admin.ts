import 'dotenv/config';
import { PrismaClient, UserScope } from '@prisma/client';
import * as argon2 from 'argon2';
import { RoleName } from '../modules/rbac/rbac.constants.js';

async function initSuperAdmin(): Promise<void> {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const fullName =
    process.env.SUPER_ADMIN_NAME?.trim() || 'RESTOVENT Platform Admin';

  if (!email || !password) {
    console.error(
      'Missing SUPER_ADMIN_EMAIL or SUPER_ADMIN_PASSWORD environment variables.',
    );
    process.exit(1);
  }

  if (password.length < 12) {
    console.error('SUPER_ADMIN_PASSWORD must be at least 12 characters long.');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const superAdminRole = await prisma.role.upsert({
      where: { name: RoleName.SUPER_ADMIN },
      update: { isSystem: true },
      create: {
        name: RoleName.SUPER_ADMIN,
        description: 'System role: SUPER_ADMIN',
        isSystem: true,
      },
    });

    const existingSuperAdmin = await prisma.userRole.findFirst({
      where: { roleId: superAdminRole.id },
      include: { user: { select: { id: true, email: true } } },
    });

    if (existingSuperAdmin) {
      console.log(
        `Super Admin already exists (${existingSuperAdmin.user.email}). Skipping creation to prevent duplicates.`,
      );
      return;
    }

    const existingUserByEmail = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUserByEmail) {
      console.error(
        'A user with SUPER_ADMIN_EMAIL already exists without SUPER_ADMIN role. Aborting.',
      );
      process.exit(1);
    }

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName,
          scope: UserScope.PLATFORM_ADMIN,
          isActive: true,
        },
      });

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: superAdminRole.id,
          restaurantId: null,
        },
      });
    });

    console.log(`Super Admin initialized successfully for ${email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

await initSuperAdmin();
