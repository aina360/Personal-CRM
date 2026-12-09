-- AlterTable
ALTER TABLE `UserModulePermission` MODIFY `module` ENUM('LEAVE', 'ATTENDANCE', 'TASKS', 'MEETINGS', 'LEADS', 'CLIENTS', 'BIRTHDAYS', 'MESSAGES', 'PROJECTS', 'EXPENSES', 'NOTES', 'FORMS', 'CALLS', 'MONTHLY_REPORT', 'WEBSITES') NOT NULL;

-- CreateTable
CREATE TABLE `Website` (
    `id` VARCHAR(191) NOT NULL,
    `companyName` VARCHAR(190) NOT NULL,
    `websiteUrl` VARCHAR(500) NULL,
    `status` ENUM('DEPLOYED', 'WAITING_FOR_APPROVAL', 'CLIENT_SENDING_DOMAIN_DETAILS') NOT NULL DEFAULT 'WAITING_FOR_APPROVAL',
    `hostingRenewalDate` DATE NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Website_status_idx`(`status`),
    INDEX `Website_hostingRenewalDate_idx`(`hostingRenewalDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Website` ADD CONSTRAINT `Website_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

