-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN     "targetCtl" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Integration" ADD COLUMN     "insightsSince" TEXT,
ADD COLUMN     "zones" JSONB;

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "insights" JSONB;

-- AlterTable
ALTER TABLE "TrainingPlan" ADD COLUMN     "fromDay" TEXT,
ADD COLUMN     "toDay" TEXT;

-- AlterTable
ALTER TABLE "StrengthWorkout" ADD COLUMN     "activityId" TEXT;

-- AlterTable
ALTER TABLE "ExerciseSet" ADD COLUMN     "muscle" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "StrengthWorkout_activityId_key" ON "StrengthWorkout"("activityId");

-- AddForeignKey
ALTER TABLE "StrengthWorkout" ADD CONSTRAINT "StrengthWorkout_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

