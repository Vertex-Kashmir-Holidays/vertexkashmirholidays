-- AlterTable
ALTER TABLE "Lead" ADD COLUMN "preferredHotelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
