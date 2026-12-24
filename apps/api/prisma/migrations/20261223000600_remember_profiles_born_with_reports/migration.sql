-- A profile typed in while reporting a loss goes away with its draft. Nothing else
-- tells it apart from one that the person had before.
ALTER TABLE "lost_reports" ADD COLUMN "animal_born_with_report" BOOLEAN NOT NULL DEFAULT false;
