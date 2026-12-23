import "dotenv/config";
import { PrismaClient } from "@prisma/client";
const email = process.argv[2]?.toLowerCase();
if (!email) throw Error("Supply the email of an existing account");
const db = new PrismaClient();
try {
  const u = await db.user.update({
    where: { email },
    data: { admin: true },
    select: { email: true },
  });
  console.log("Admin role assigned to", u.email);
} finally {
  await db.$disconnect();
}
