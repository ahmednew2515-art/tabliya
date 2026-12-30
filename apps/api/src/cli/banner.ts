import { PrismaClient } from '@prisma/client';
import qrcode from 'qrcode-terminal';

/** Prints the address staff and customers open on the shop's Wi-Fi: node dist/src/cli/banner.js */
async function main() {
  const url = process.env.PUBLIC_WEB_URL;
  if (url) {
    console.log(`\n  طبلية · Tabliya\n  ${url}\n  ${url}/login  (staff)\n`);
    qrcode.generate(url, { small: true });
  } else {
    console.log('\n  PUBLIC_WEB_URL is not set: run ./infra/local.sh to detect the network address and print a QR code.\n');
  }
  const db = new PrismaClient();
  try {
    console.log(`  restaurants: ${await db.restaurant.count()}`);
  } finally {
    await db.$disconnect();
  }
}
void main();
