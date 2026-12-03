-- AlterTable: bill_payments & bills enums
ALTER TABLE `bills`
    MODIFY COLUMN `paymentStatus` ENUM('UNPAID', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'SUCCESS', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
    MODIFY COLUMN `paymentMethod` ENUM('CASH', 'UPI', 'CARD', 'NET_BANKING', 'BANK_TRANSFER', 'OTHER', 'ONLINE', 'MANUAL') NULL;

ALTER TABLE `bill_payments`
    MODIFY COLUMN `method` ENUM('CASH', 'UPI', 'CARD', 'NET_BANKING', 'BANK_TRANSFER', 'OTHER', 'ONLINE', 'MANUAL') NOT NULL,
    MODIFY COLUMN `status` ENUM('UNPAID', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'SUCCESS', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PAID';

-- AlterTable: subscription_plans
ALTER TABLE `subscription_plans`
    ADD COLUMN `currency` VARCHAR(10) NOT NULL DEFAULT 'INR';

-- AlterTable: subscriptions
ALTER TABLE `subscriptions`
    ADD COLUMN `planNameSnapshot` VARCHAR(100) NOT NULL DEFAULT 'Growth Plan',
    ADD COLUMN `priceSnapshot` DECIMAL(10, 2) NOT NULL DEFAULT 799.00,
    ADD COLUMN `currencySnapshot` VARCHAR(10) NOT NULL DEFAULT 'INR',
    ADD COLUMN `trialStartedAt` DATETIME(3) NULL,
    ADD COLUMN `cancelledAt` DATETIME(3) NULL,
    ADD COLUMN `suspendedAt` DATETIME(3) NULL;

-- AlterTable: subscription_payments
ALTER TABLE `subscription_payments`
    MODIFY COLUMN `status` ENUM('UNPAID', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'SUCCESS', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'PENDING',
    ADD COLUMN `planNameSnapshot` VARCHAR(100) NULL,
    ADD COLUMN `currency` VARCHAR(10) NOT NULL DEFAULT 'INR',
    ADD COLUMN `paymentMethod` ENUM('CASH', 'UPI', 'CARD', 'NET_BANKING', 'BANK_TRANSFER', 'OTHER', 'ONLINE', 'MANUAL') NOT NULL DEFAULT 'UPI',
    ADD COLUMN `verifiedAt` DATETIME(3) NULL;

-- AlterTable: notifications
ALTER TABLE `notifications`
    ADD COLUMN `idempotencyKey` VARCHAR(128) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `notifications_idempotencyKey_key` ON `notifications`(`idempotencyKey`);
