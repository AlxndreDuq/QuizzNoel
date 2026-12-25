-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Question" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "themeId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'qcm',
    "choices" TEXT NOT NULL,
    "correctIndex" INTEGER NOT NULL,
    "songTitle" TEXT,
    "songArtist" TEXT,
    "timeLimit" INTEGER NOT NULL DEFAULT 30,
    "mediaType" TEXT,
    "mediaFile" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Question_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "Theme" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Question" ("choices", "correctIndex", "createdAt", "id", "mediaFile", "mediaType", "text", "themeId", "timeLimit") SELECT "choices", "correctIndex", "createdAt", "id", "mediaFile", "mediaType", "text", "themeId", "timeLimit" FROM "Question";
DROP TABLE "Question";
ALTER TABLE "new_Question" RENAME TO "Question";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
