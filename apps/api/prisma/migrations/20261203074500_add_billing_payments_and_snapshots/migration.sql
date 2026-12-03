-- AlterTable: tax_configs
ALTER TABLE `tax_configs`
    ADD COLUMN `isInclusive` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable: bills
ALTER TABLE `bills`
    MODIFY COLUMN `paymentStatus` ENUM('UNPAID', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
    MODIFY COLUMN `paymentMethod` ENUM('CASH', 'UPI', 'CARD', 'OTHER', 'ONLINE', 'MANUAL') NULL,
    ADD COLUMN `billStatus` VARCHAR(30) NOT NULL DEFAULT 'ISSUED',
    ADD COLUMN `idempotencyKey` VARCHAR(128) NULL,
    ADD COLUMN `discountSnapshot` JSON NULL,
    ADD COLUMN `taxableAmount` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN `paidAmount` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN `restaurantSnapshot` JSON NULL;

-- CreateIndex
CREATE UNIQUE INDEX `bills_idempotencyKey_key` ON `bills`(`idempotencyKey`);

-- CreateIndex
CREATE INDEX `bills_restaurantId_createdAt_idx` ON `bills`(`restaurantId`, `createdAt`);

-- AlterTable: bill_items
ALTER TABLE `bill_items`
    ADD COLUMN `orderNumber` VARCHAR(40) NOT NULL DEFAULT '',
    ADD COLUMN `variantName` VARCHAR(80) NULL,
    ADD COLUMN `addonsSnapshot` JSON NULL;

-- CreateTable: bill_payments
CREATE TABLE `bill_payments` (
    `id` VARCHAR(191) NOT NULL,
    `restaurantId` VARCHAR(191) NOT NULL,
    `branchId` VARCHAR(191) NOT NULL,
    `billId` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `method` ENUM('CASH', 'UPI', 'CARD', 'OTHER', 'ONLINE', 'MANUAL') NOT NULL,
    `status` ENUM('UNPAID', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PAID',
    `referenceNote` VARCHAR(150) NULL,
    `idempotencyKey` VARCHAR(128) NOT NULL,
    `recordedById` VARCHAR(191) NOT NULL,
    `paidAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `bill_payments_idempotencyKey_key`(`idempotencyKey`),
    INDEX `bill_payments_billId_idx`(`billId`),
    INDEX `bill_payments_restaurantId_branchId_paidAt_idx`(`restaurantId`, `branchId`, `paidAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `bill_payments` ADD CONSTRAINT `bill_payments_billId_fkey` FOREIGN KEY (`billId`) REFERENCES `bills`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
