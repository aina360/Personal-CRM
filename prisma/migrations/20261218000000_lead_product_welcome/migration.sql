-- AlterTable
ALTER TABLE `WhatsAppSettings` ADD COLUMN `welcomeByProduct` JSON NULL;

-- CreateTable
CREATE TABLE `LeadWelcomeEmail` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'default',
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `subject` VARCHAR(255) NOT NULL,
    `body` TEXT NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
