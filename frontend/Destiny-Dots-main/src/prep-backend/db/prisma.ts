import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prep-prisma/client";

const globalForPrepPrisma = globalThis as unknown as {
  prepPrisma: PrismaClient | undefined;
};

function createPrepClient() {
  const connectionString =
    process.env.PREP_DATABASE_URL || process.env.DATABASE_URL || "";
  const isLocalPrismaDev = /localhost:5121\d/.test(connectionString);
  const adapter = new PrismaPg(
    {
      connectionString,
      max: isLocalPrismaDev ? 1 : 10,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 15_000,
    },
    { schema: "mock_prep" }
  );
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrepPrisma.prepPrisma ?? createPrepClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrepPrisma.prepPrisma = prisma;
}
