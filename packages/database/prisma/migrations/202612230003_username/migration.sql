ALTER TABLE "User" ADD COLUMN "username" TEXT;
UPDATE "User" SET "username" = 'cumbre' WHERE "passwordHash" IS NOT NULL;
