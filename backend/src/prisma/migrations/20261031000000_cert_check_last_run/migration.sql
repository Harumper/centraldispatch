-- Certificates top refonte lot 2: when the last certificate sweep finished (scheduled or « run now »).
ALTER TABLE "AppSettings" ADD COLUMN     "certCheckLastRunAt" TIMESTAMP(3);
