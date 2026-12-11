-- AlterTable
ALTER TABLE `Meeting` ADD COLUMN `clientId` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `Meeting_clientId_idx` ON `Meeting`(`clientId`);

-- AddForeignKey
ALTER TABLE `Meeting` ADD CONSTRAINT `Meeting_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `SocialClient`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

