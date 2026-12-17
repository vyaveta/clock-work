-- The "Image storage" step became the "Assets" step (pictures, short videos and documents).
-- Renaming an enum value keeps every existing step: rows that said IMAGE_STORAGE now say ASSETS.
ALTER TYPE "NodeType" RENAME VALUE 'IMAGE_STORAGE' TO 'ASSETS';
