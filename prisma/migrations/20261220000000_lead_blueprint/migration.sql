-- AlterTable
ALTER TABLE `Lead` ADD COLUMN `lostReason` VARCHAR(40) NULL;

-- CreateTable
CREATE TABLE `LeadBlueprint` (
    `key` VARCHAR(64) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `transitions` JSON NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
