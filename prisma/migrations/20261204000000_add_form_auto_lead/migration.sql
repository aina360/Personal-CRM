-- AlterTable
ALTER TABLE `Form` ADD COLUMN `autoLead` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `autoLeadFieldId` VARCHAR(191) NULL,
    ADD COLUMN `autoLeadOperator` VARCHAR(191) NULL,
    ADD COLUMN `autoLeadValue` TEXT NULL;

