-- A collar comes in colours that no coat has, so it gets a list of its own.
ALTER TYPE "CollarColor" RENAME TO "CollarColorBefore";
CREATE TYPE "CollarColor" AS ENUM ('RED', 'BLUE', 'GREEN', 'YELLOW', 'ORANGE', 'PINK', 'PURPLE', 'BLACK', 'WHITE', 'GREY', 'BROWN', 'MULTICOLOR', 'OTHER');

ALTER TABLE "animals" ALTER COLUMN "collar_color" TYPE "CollarColor" USING (
  CASE "collar_color"::text
    WHEN 'TAN' THEN 'BROWN'
    WHEN 'TABBY' THEN 'MULTICOLOR'
    WHEN 'TRICOLOR' THEN 'MULTICOLOR'
    WHEN 'MIXED' THEN 'MULTICOLOR'
    ELSE "collar_color"::text
  END
)::"CollarColor";

ALTER TABLE "lost_reports" ALTER COLUMN "collar_color" TYPE "CollarColor" USING (
  CASE "collar_color"::text
    WHEN 'TAN' THEN 'BROWN'
    WHEN 'TABBY' THEN 'MULTICOLOR'
    WHEN 'TRICOLOR' THEN 'MULTICOLOR'
    WHEN 'MIXED' THEN 'MULTICOLOR'
    ELSE "collar_color"::text
  END
)::"CollarColor";

ALTER TABLE "sightings" ALTER COLUMN "collar_color" TYPE "CollarColor" USING (
  CASE "collar_color"::text
    WHEN 'TAN' THEN 'BROWN'
    WHEN 'TABBY' THEN 'MULTICOLOR'
    WHEN 'TRICOLOR' THEN 'MULTICOLOR'
    WHEN 'MIXED' THEN 'MULTICOLOR'
    ELSE "collar_color"::text
  END
)::"CollarColor";

DROP TYPE "CollarColorBefore";
