-- AlterTable
ALTER TABLE `UserModulePermission` MODIFY `module` ENUM('LEAVE', 'ATTENDANCE', 'TASKS', 'MEETINGS', 'LEADS', 'CLIENTS', 'BIRTHDAYS', 'MESSAGES', 'PROJECTS', 'EXPENSES', 'NOTES', 'FORMS', 'CALLS', 'MONTHLY_REPORT') NOT NULL;

-- CreateTable
CREATE TABLE `ClientContentPlan` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `startDate` DATE NULL,
    `weeklyPattern` JSON NULL,
    `postingTime` VARCHAR(5) NULL,
    `platforms` VARCHAR(191) NULL,
    `editDueDaysBefore` INTEGER NOT NULL DEFAULT 1,
    `serviceStatus` ENUM('ACTIVE', 'PAUSED', 'STOPPED') NOT NULL DEFAULT 'ACTIVE',
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ClientContentPlan_clientId_key`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClientReportEntry` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `date` DATE NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `script` TEXT NULL,
    `caption` TEXT NULL,
    `pages` INTEGER NULL,
    `editDueDate` DATE NULL,
    `postedOn` DATE NULL,
    `postingTime` VARCHAR(5) NULL,
    `videoLink` TEXT NULL,
    `notes` TEXT NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ClientReportEntry_date_idx`(`date`),
    INDEX `ClientReportEntry_clientId_date_idx`(`clientId`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClientReportPost` (
    `id` VARCHAR(191) NOT NULL,
    `entryId` VARCHAR(191) NOT NULL,
    `platform` ENUM('FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'TWITTER', 'YOUTUBE') NOT NULL,
    `type` ENUM('POST', 'CAROUSEL', 'REEL', 'STORY') NOT NULL,
    `status` ENUM('IDEA', 'EDITING', 'EDITED', 'CHANGES', 'IN_REVIEW', 'APPROVED', 'SCHEDULED', 'POSTED', 'LEFT') NOT NULL DEFAULT 'IDEA',
    `postLink` TEXT NULL,
    `views` INTEGER NOT NULL DEFAULT 0,
    `reach` INTEGER NOT NULL DEFAULT 0,
    `likes` INTEGER NOT NULL DEFAULT 0,
    `followers` INTEGER NOT NULL DEFAULT 0,
    `leads` INTEGER NOT NULL DEFAULT 0,
    `position` INTEGER NOT NULL DEFAULT 0,

    INDEX `ClientReportPost_entryId_idx`(`entryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ClientContentPlan` ADD CONSTRAINT `ClientContentPlan_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `SocialClient`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClientReportEntry` ADD CONSTRAINT `ClientReportEntry_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `SocialClient`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClientReportEntry` ADD CONSTRAINT `ClientReportEntry_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClientReportEntry` ADD CONSTRAINT `ClientReportEntry_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ClientReportPost` ADD CONSTRAINT `ClientReportPost_entryId_fkey` FOREIGN KEY (`entryId`) REFERENCES `ClientReportEntry`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

