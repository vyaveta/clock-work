-- AlterEnum
-- Flow control nodes: Delay pauses a run, If/Else sends it down one of two branches.
ALTER TYPE "NodeType" ADD VALUE 'DELAY';
ALTER TYPE "NodeType" ADD VALUE 'IF_ELSE';
