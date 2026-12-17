-- CreateTable
CREATE TABLE `LeadStageMessage` (
    `status` ENUM('NEW', 'CONTACTED', 'MEETING', 'QUALIFIED', 'PROPOSAL_SENT', 'NEGOTIATION', 'WON', 'LOST') NOT NULL,
    `whatsappTemplate` VARCHAR(512) NULL,
    `whatsappLang` VARCHAR(16) NULL,
    `whatsappVars` JSON NULL,
    `emailEnabled` BOOLEAN NOT NULL DEFAULT false,
    `emailSubject` VARCHAR(255) NOT NULL DEFAULT '',
    `emailBody` TEXT NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`status`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LeadStageMessageJob` (
    `id` VARCHAR(191) NOT NULL,
    `leadId` VARCHAR(191) NOT NULL,
    `status` ENUM('NEW', 'CONTACTED', 'MEETING', 'QUALIFIED', 'PROPOSAL_SENT', 'NEGOTIATION', 'WON', 'LOST') NOT NULL,
    `state` ENUM('PENDING', 'SENT', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `dueAt` DATETIME(3) NOT NULL,
    `queuedById` VARCHAR(191) NOT NULL,
    `processedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `LeadStageMessageJob_state_dueAt_idx`(`state`, `dueAt`),
    UNIQUE INDEX `LeadStageMessageJob_leadId_status_key`(`leadId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `LeadStageMessageJob` ADD CONSTRAINT `LeadStageMessageJob_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `Lead`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
