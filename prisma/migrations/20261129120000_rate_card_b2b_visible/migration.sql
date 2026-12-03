-- AlterTable
ALTER TABLE "RateCard" ADD COLUMN "b2bVisible" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "b2bExpiryNotifiedAt" TIMESTAMP(3);
