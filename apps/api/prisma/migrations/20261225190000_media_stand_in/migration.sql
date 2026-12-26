-- Stand-in pictures (docs/adr/0028-stand-in-pictures.md).
--
--   media_licence     gains "stand_in": a picture copied from another site to fill a place
--                     until the store has a photograph of its own. The store has no permission
--                     to use it, so it is shown only where demo data is allowed.

-- AlterEnum
ALTER TYPE "media_licence" ADD VALUE 'stand_in';
