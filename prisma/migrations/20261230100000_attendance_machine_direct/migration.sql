-- AlterTable
ALTER TABLE `AttendanceMachine` ADD COLUMN `cloudId` VARCHAR(32) NULL,
    ADD COLUMN `deviceCode` VARCHAR(16) NULL,
    ADD COLUMN `directSeenAt` DATETIME(3) NULL;
