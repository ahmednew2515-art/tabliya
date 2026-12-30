import { PrismaClient } from '@prisma/client';
import { DEFAULT_ROLE_PERMISSIONS, ROLE_KEYS, ROLE_NAMES } from '@tabliya/contracts';
import bcrypt from 'bcryptjs';

/** Creates a real tenant: OWNER_PASSWORD=... create-restaurant <slug> <nameAr> <nameEn> <ownerEmail> */
async function main() {
  const [slug, nameAr, nameEn, email] = process.argv.slice(2);
  const password = process.env.OWNER_PASSWORD;
  if (!slug || !/^[a-z0-9-]{2,30}$/.test(slug) || !nameAr || !nameEn || !email || !password || password.length < 8) {
    console.error('Usage: OWNER_PASSWORD=<8+ chars> create-restaurant <slug> <nameAr> <nameEn> <ownerEmail>');
    process.exitCode = 1;
    return;
  }
  const db = new PrismaClient();
  try {
    await db.$transaction(async (tx) => {
      const r = await tx.restaurant.create({ data: { slug, nameAr, nameEn } });
      const branch = await tx.branch.create({ data: { restaurantId: r.id, name: 'الفرع الرئيسي' } });
      await tx.kitchenStation.create({ data: { restaurantId: r.id, nameAr: 'المطبخ', nameEn: 'Kitchen' } });
      let ownerRole = '';
      for (const key of ROLE_KEYS) {
        const role = await tx.role.create({
          data: { restaurantId: r.id, key, nameAr: ROLE_NAMES[key].ar, nameEn: ROLE_NAMES[key].en, permissions: DEFAULT_ROLE_PERMISSIONS[key] },
        });
        if (key === 'OWNER') ownerRole = role.id;
      }
      await tx.user.create({
        data: {
          restaurantId: r.id, branchId: branch.id, roleId: ownerRole, name: 'المالك', email: email.toLowerCase(),
          passwordHash: await bcrypt.hash(password, 10),
        },
      });
    });
    console.log(`Created restaurant "${slug}". Sign in as ${email}.`);
  } finally {
    await db.$disconnect();
  }
}
void main();
