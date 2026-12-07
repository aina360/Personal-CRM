-- AlterTable
ALTER TABLE `SocialClient` ADD COLUMN `departmentId` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `SocialClient_departmentId_idx` ON `SocialClient`(`departmentId`);

-- AddForeignKey
ALTER TABLE `SocialClient` ADD CONSTRAINT `SocialClient_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill. A client with no Social Media work, added by a department's own
-- user, belongs to that department.
UPDATE `SocialClient` c
JOIN `User` u ON u.`id` = c.`createdById`
SET c.`departmentId` = u.`departmentId`
WHERE u.`role` = 'DEPARTMENT_USER'
  AND u.`departmentId` IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM `SocialPlatformAccount` x WHERE x.`clientId` = c.`id`)
  AND NOT EXISTS (SELECT 1 FROM `SocialContentItem` x WHERE x.`clientId` = c.`id`)
  AND NOT EXISTS (SELECT 1 FROM `SocialAdCampaign` x WHERE x.`clientId` = c.`id`)
  AND NOT EXISTS (SELECT 1 FROM `SocialMonthlyReport` x WHERE x.`clientId` = c.`id`)
  AND NOT EXISTS (SELECT 1 FROM `SocialContentCalendarSlot` x WHERE x.`clientId` = c.`id`)
  AND NOT EXISTS (SELECT 1 FROM `ClientContentPlan` x WHERE x.`clientId` = c.`id`)
  AND NOT EXISTS (SELECT 1 FROM `ClientReportEntry` x WHERE x.`clientId` = c.`id`);

-- Everything else was the Social Media department's. Left empty when there is
-- no such department, which the app also treats as Social Media.
UPDATE `SocialClient`
SET `departmentId` = (
  SELECT `id` FROM `Department`
  WHERE LOWER(`name`) LIKE '%social%' OR LOWER(`slug`) LIKE '%social%'
  ORDER BY `createdAt`
  LIMIT 1
)
WHERE `departmentId` IS NULL;
