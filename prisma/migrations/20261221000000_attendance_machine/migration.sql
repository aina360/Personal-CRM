-- AlterTable
ALTER TABLE `Attendance` ADD COLUMN `machineIn` DATETIME(3) NULL,
    ADD COLUMN `machineOut` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `AttendanceMachine` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'default',
    `tokenHash` CHAR(64) NULL,
    `startDate` DATE NOT NULL,
    `closedThrough` DATE NULL,
    `lastSeenAt` DATETIME(3) NULL,
    `lastDownloadAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttendanceMachineUser` (
    `machineId` VARCHAR(32) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AttendanceMachineUser_userId_idx`(`userId`),
    PRIMARY KEY (`machineId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttendancePunch` (
    `machineId` VARCHAR(32) NOT NULL,
    `at` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AttendancePunch_at_idx`(`at`),
    PRIMARY KEY (`machineId`, `at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AttendanceMachineUser` ADD CONSTRAINT `AttendanceMachineUser_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
