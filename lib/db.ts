import { Prisma, PrismaClient } from '@/lib/generated/prisma/client'
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";
const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
});

const globalForPrisma = global as unknown as {
    prisma: PrismaClient
    prismaModels?: string
}

// In dev the client is kept across reloads. After `prisma generate` adds a model, the
// kept client would not know it, so it is replaced when the model list changes.
const models = Object.keys(Prisma.ModelName).join(",")
const prisma = globalForPrisma.prisma && globalForPrisma.prismaModels === models
    ? globalForPrisma.prisma
    : new PrismaClient({adapter})

if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = prisma
    globalForPrisma.prismaModels = models
}

export default prisma
