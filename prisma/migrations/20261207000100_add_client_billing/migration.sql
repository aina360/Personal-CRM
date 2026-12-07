-- AlterTable
ALTER TABLE `SocialClient` ADD COLUMN `address` TEXT NULL,
    ADD COLUMN `deliveryDate` DATE NULL,
    ADD COLUMN `gstNumber` VARCHAR(191) NULL,
    ADD COLUMN `projectValue` DECIMAL(12, 2) NULL,
    ADD COLUMN `renewalDate` DATE NULL,
    ADD COLUMN `service` VARCHAR(191) NULL,
    ADD COLUMN `startDate` DATE NULL,
    ADD COLUMN `websiteUrl` VARCHAR(500) NULL;

-- CreateTable
CREATE TABLE `ClientPayment` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `percent` DECIMAL(5, 2) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `dueDate` DATE NULL,
    `invoiceSentOn` DATE NULL,
    `receivedOn` DATE NULL,
    `note` VARCHAR(500) NULL,
    `invoiceFileName` VARCHAR(191) NULL,
    `invoiceFilePath` VARCHAR(191) NULL,
    `invoiceData` LONGTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ClientPayment_clientId_idx`(`clientId`),
    INDEX `ClientPayment_invoiceFilePath_idx`(`invoiceFilePath`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ClientPayment` ADD CONSTRAINT `ClientPayment_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `SocialClient`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

