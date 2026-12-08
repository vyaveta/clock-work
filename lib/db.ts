import { Prisma, PrismaClient } from '@/lib/generated/prisma/client'
import * as enums from '@/lib/generated/prisma/enums'
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";
const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
});

const globalForPrisma = global as unknown as {
    prisma: PrismaClient
    prismaModels?: string
}

// In dev the client is kept across reloads. After `prisma generate` adds a model, a column
// or an enum value, the kept client would reject it, so it is replaced when any of those change.
const models = JSON.stringify([
    Object.entries(Prisma).filter(([key]) => key.endsWith("ScalarFieldEnum")),
    enums,
])
const prisma = globalForPrisma.prisma && globalForPrisma.prismaModels === models
    ? globalForPrisma.prisma
    : new PrismaClient({adapter})

if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = prisma
    globalForPrisma.prismaModels = models
}

export default prisma
