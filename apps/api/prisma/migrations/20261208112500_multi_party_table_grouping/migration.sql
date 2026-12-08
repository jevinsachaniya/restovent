-- AlterTable
ALTER TABLE `table_sessions`
  MODIFY COLUMN `sessionToken` VARCHAR(128) NULL,
  ADD COLUMN `groupCode` VARCHAR(40) NOT NULL DEFAULT 'Group A',
  ADD COLUMN `guestCount` INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX `table_sessions_tableId_status_restaurantId_branchId_idx`
  ON `table_sessions`(`tableId`, `status`, `restaurantId`, `branchId`);

-- CreateTable
CREATE TABLE `table_session_credentials` (
  `id` VARCHAR(191) NOT NULL,
  `tableSessionId` VARCHAR(191) NOT NULL,
  `tokenHash` VARCHAR(128) NOT NULL,
  `isOwner` BOOLEAN NOT NULL DEFAULT false,
  `lastActiveAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `revokedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `table_session_credentials_tokenHash_key`(`tokenHash`),
  INDEX `table_session_credentials_tableSessionId_idx`(`tableSessionId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `group_invitations` (
  `id` VARCHAR(191) NOT NULL,
  `restaurantId` VARCHAR(191) NOT NULL,
  `branchId` VARCHAR(191) NOT NULL,
  `tableId` VARCHAR(191) NOT NULL,
  `tableSessionId` VARCHAR(191) NOT NULL,
  `codeHash` VARCHAR(128) NOT NULL,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `expiresAt` DATETIME(3) NOT NULL,
  `revokedAt` DATETIME(3) NULL,
  `revokedById` VARCHAR(191) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `group_invitations_codeHash_key`(`codeHash`),
  INDEX `group_invitations_tableSessionId_isActive_idx`(`tableSessionId`, `isActive`),
  INDEX `group_invitations_tableId_isActive_idx`(`tableId`, `isActive`),
  INDEX `group_invitations_restaurantId_branchId_idx`(`restaurantId`, `branchId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `table_session_credentials`
  ADD CONSTRAINT `table_session_credentials_tableSessionId_fkey`
  FOREIGN KEY (`tableSessionId`) REFERENCES `table_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `group_invitations`
  ADD CONSTRAINT `group_invitations_restaurantId_fkey`
  FOREIGN KEY (`restaurantId`) REFERENCES `restaurants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `group_invitations`
  ADD CONSTRAINT `group_invitations_branchId_fkey`
  FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `group_invitations`
  ADD CONSTRAINT `group_invitations_tableId_fkey`
  FOREIGN KEY (`tableId`) REFERENCES `tables`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `group_invitations`
  ADD CONSTRAINT `group_invitations_tableSessionId_fkey`
  FOREIGN KEY (`tableSessionId`) REFERENCES `table_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
