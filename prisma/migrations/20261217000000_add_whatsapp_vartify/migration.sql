-- CreateTable
CREATE TABLE `WhatsAppSettings` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'default',
    `apiToken` TEXT NULL,
    `webhookSecret` TEXT NULL,
    `accountEmail` VARCHAR(255) NULL,
    `accountName` VARCHAR(200) NULL,
    `welcomeTemplate` VARCHAR(512) NULL,
    `welcomeTemplateLang` VARCHAR(16) NULL,
    `welcomeTemplateVars` JSON NULL,
    `updatedById` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WhatsAppInbound` (
    `id` VARCHAR(191) NOT NULL,
    `vartifyMessageId` INTEGER NOT NULL,
    `conversationId` INTEGER NOT NULL,
    `phone` VARCHAR(20) NULL,
    `body` TEXT NULL,
    `leadId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `WhatsAppInbound_vartifyMessageId_key`(`vartifyMessageId`),
    INDEX `WhatsAppInbound_leadId_createdAt_idx`(`leadId`, `createdAt`),
    INDEX `WhatsAppInbound_conversationId_idx`(`conversationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WhatsAppInbound` ADD CONSTRAINT `WhatsAppInbound_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `Lead`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
