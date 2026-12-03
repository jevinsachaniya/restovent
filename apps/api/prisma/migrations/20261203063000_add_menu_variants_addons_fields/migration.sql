-- AlterTable
ALTER TABLE `item_addons`
    ADD COLUMN `groupId` VARCHAR(191) NULL,
    ADD COLUMN `sortOrder` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `item_variants`
    ADD COLUMN `sortOrder` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `menu_categories`
    ADD COLUMN `deletedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `menu_items`
    ADD COLUMN `deletedAt` DATETIME(3) NULL,
    ADD COLUMN `foodLabel` VARCHAR(30) NULL,
    ADD COLUMN `imageKey` VARCHAR(300) NULL,
    ADD COLUMN `prepTimeMinutes` INTEGER NULL;

-- CreateTable
CREATE TABLE `item_addon_groups` (
    `id` VARCHAR(191) NOT NULL,
    `restaurantId` VARCHAR(191) NOT NULL,
    `menuItemId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `isRequired` BOOLEAN NOT NULL DEFAULT false,
    `minSelections` INTEGER NOT NULL DEFAULT 0,
    `maxSelections` INTEGER NOT NULL DEFAULT 1,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `item_addon_groups_restaurantId_menuItemId_idx`(`restaurantId`, `menuItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `item_addons_groupId_idx` ON `item_addons`(`groupId`);

-- CreateIndex
CREATE INDEX `menu_categories_restaurantId_branchId_isActive_deletedAt_idx` ON `menu_categories`(`restaurantId`, `branchId`, `isActive`, `deletedAt`);

-- CreateIndex
CREATE INDEX `menu_items_restaurantId_categoryId_isActive_deletedAt_idx` ON `menu_items`(`restaurantId`, `categoryId`, `isActive`, `deletedAt`);

-- AddForeignKey
ALTER TABLE `item_addon_groups` ADD CONSTRAINT `item_addon_groups_menuItemId_fkey` FOREIGN KEY (`menuItemId`) REFERENCES `menu_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `item_addons` ADD CONSTRAINT `item_addons_groupId_fkey` FOREIGN KEY (`groupId`) REFERENCES `item_addon_groups`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
