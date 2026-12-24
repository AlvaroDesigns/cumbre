-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN     "deviceProvider" TEXT NOT NULL DEFAULT 'garmin',
ADD COLUMN     "deviceModel" TEXT;

-- AlterTable
ALTER TABLE "Integration" ADD COLUMN     "apiKey" TEXT,
ADD COLUMN     "deviceModel" TEXT;
