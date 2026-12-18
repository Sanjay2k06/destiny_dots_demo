import "dotenv/config";
import { defineConfig } from "prisma/config";

function withMockPrepSchema(raw: string): string {
  if (!raw) return "";
  if (raw.includes("schema=")) return raw;
  return raw + (raw.includes("?") ? "&schema=mock_prep" : "?schema=mock_prep");
}

export default defineConfig({
  schema: "prisma/prep.prisma",
  datasource: {
    url: withMockPrepSchema(process.env.PREP_DATABASE_URL || process.env.DIRECT_URL || process.env.DATABASE_URL || ""),
  },
});
