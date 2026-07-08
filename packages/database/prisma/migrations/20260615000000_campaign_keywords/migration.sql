-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[];

