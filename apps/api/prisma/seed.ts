import { PrismaClient } from '@prisma/client';
import { DEFAULT_ROLE_PERMISSIONS, ROLE_KEYS, ROLE_NAMES, computeBill, lineTotal, uid } from '@tabliya/contracts';
import bcrypt from 'bcryptjs';
import { Art, Mood, NIGHT, WARM, dishSvg } from './art';

type Mod = [string, string, number];
type Group = { ar: string; en: string; min: number; max: number; mods: Mod[] };
type Row = [ar: string, en: string, descAr: string, descEn: string, pounds: number, art: Art, station: number, course: string, tags: string, groups?: Group[], juice?: string];

const size: Group = { ar: 'الحجم', en: 'Size', min: 1, max: 1, mods: [['ربع كيلو', 'Quarter kilo', 0], ['تلت كيلو', 'Third kilo', 45], ['نص كيلو', 'Half kilo', 120]] };
const extras: Group = { ar: 'إضافات', en: 'Extras', min: 0, max: 3, mods: [['طحينة', 'Tahini', 15], ['عيش بلدي زيادة', 'Extra baladi bread', 8], ['مخلل', 'Pickles', 10]] };
const spice: Group = { ar: 'الشطة', en: 'Heat', min: 1, max: 1, mods: [['من غير', 'None', 0], ['وسط', 'Medium', 0], ['نار', 'Hot', 0]] };
const burgerAdds: Group = { ar: 'زوّد على البرجر', en: 'Add to your burger', min: 0, max: 3, mods: [['جبنة شيدر', 'Cheddar', 20], ['بيف بيكون', 'Beef bacon', 35], ['هالابينو', 'Jalapeño', 10]] };
const sugar: Group = { ar: 'السكر', en: 'Sugar', min: 1, max: 1, mods: [['سادة', 'No sugar', 0], ['مظبوط', 'Medium', 0], ['زيادة', 'Extra', 0]] };
const milk: Group = { ar: 'اللبن', en: 'Milk', min: 0, max: 1, mods: [['لبن لوز', 'Almond milk', 25], ['لبن شوفان', 'Oat milk', 25]] };

interface Shop {
  slug: string; ar: string; en: string; phone: string; mood: Mood;
  stations: Array<[string, string]>;
  categories: Array<{ ar: string; en: string; items: Row[] }>;
  zones: Array<[string, string, number, number, number]>;
}

const LAMMA: Shop = {
  slug: 'lamma', ar: 'مطعم اللمة', en: 'El Lamma Kitchen', phone: '0227501234', mood: WARM,
  stations: [['المشويات', 'Grill'], ['المطبخ', 'Kitchen'], ['البار', 'Bar']],
  categories: [
    { ar: 'من على الفحم', en: 'From the charcoal', items: [
      ['كفتة بلدي', 'Baladi kofta', 'لحمة بقري مفرومة بالبقدونس والبصل على الفحم، مع عيش وطحينة', 'Charcoal minced beef with parsley and onion, bread and tahini', 135, 'kofta', 0, 'MAIN', 'grilled,popular,heavy', [size, extras]],
      ['كباب ضاني', 'Lamb kebab', 'مكعبات ضاني متبلة يوم كامل', 'Lamb cubes marinated overnight', 190, 'kebab', 0, 'MAIN', 'grilled,heavy', [size, extras]],
      ['نص فرخة مشوية', 'Half grilled chicken', 'تتبيلة ليمون وزعتر، مع رز وسلطة', 'Lemon-thyme marinade with rice and salad', 165, 'chicken', 0, 'MAIN', 'grilled,popular', [spice, extras]],
      ['مشكل مشويات', 'Mixed grill', 'كفتة وكباب وشيش طاووق لفرد جامد', 'Kofta, kebab and shish tawook for a hungry one', 285, 'mixgrill', 0, 'MAIN', 'grilled,heavy,new', [extras]],
    ] },
    { ar: 'طواجن وأكل بيتي', en: 'Home cooking', items: [
      ['كشري اللمة', 'Lamma koshari', 'رز وعدس ومكرونة وحمص وتقلية ودقة', 'Rice, lentils, pasta, chickpeas, fried onion and garlic vinegar', 55, 'koshari', 1, 'MAIN', 'vegetarian,popular', [spice]],
      ['ملوخية بالتقلية', 'Molokhia', 'ملوخية خضرا بالتوم والكزبرة', 'Green molokhia with garlic and coriander', 45, 'molokhia', 1, 'SIDE', 'hot,light'],
      ['شوربة عدس', 'Lentil soup', 'بالليمون والعيش المحمص', 'With lemon and toasted bread', 40, 'soup', 1, 'SIDE', 'vegetarian,hot,light'],
      ['رز بالشعرية', 'Vermicelli rice', 'رز مصري بالسمنة البلدي', 'Egyptian rice with ghee and vermicelli', 30, 'rice', 1, 'SIDE', 'vegetarian'],
    ] },
    { ar: 'ساندوتشات', en: 'Sandwiches', items: [
      ['حواوشي اللمة', 'Hawawshi', 'عيش بلدي محشي لحمة متبلة ومخبوز', 'Baladi bread stuffed with spiced beef, oven baked', 85, 'sandwich', 1, 'MAIN', 'spicy,popular', [spice]],
      ['كبدة إسكندراني', 'Alexandrian liver', 'كبدة بالفلفل والتوم والليمون', 'Liver with peppers, garlic and lime', 70, 'liver', 1, 'MAIN', 'spicy', [spice]],
      ['برجر الطبلية', 'Tabliya burger', 'لحمة 180 جرام وجبنة وصوص البيت', '180g patty, cheese and house sauce', 145, 'burger', 0, 'MAIN', 'grilled', [burgerAdds]],
      ['كومبو اللمة', 'Lamma combo', 'برجر + بطاطس + كولا', 'Burger + fries + cola', 199, 'combo', 0, 'MAIN', 'combo,popular', [burgerAdds]],
    ] },
    { ar: 'سلطات ومقبلات', en: 'Salads & dips', items: [
      ['سلطة بلدي', 'Baladi salad', 'طماطم وخيار وبصل وجرجير', 'Tomato, cucumber, onion and rocket', 30, 'salad', 1, 'SIDE', 'vegetarian,light,cold'],
      ['طحينة', 'Tahini dip', 'طحينة بالليمون والكمون', 'With lemon and cumin', 22, 'tahina', 1, 'SIDE', 'vegetarian,cold'],
      ['بطاطس محمرة', 'French fries', 'مقرمشة بملح وشطة', 'Crispy, salted', 45, 'fries', 1, 'SIDE', 'vegetarian,popular'],
    ] },
    { ar: 'حلو', en: 'Sweets', items: [
      ['أم علي', 'Om Ali', 'بالمكسرات والقشطة، طالعة من الفرن', 'With nuts and cream, straight from the oven', 65, 'omali', 1, 'DESSERT', 'sweet,hot,popular'],
      ['كنافة بالقشطة', 'Konafa with cream', 'سمنة بلدي وفستق', 'Ghee and pistachio', 70, 'konafa', 1, 'DESSERT', 'sweet'],
    ] },
    { ar: 'مشروبات', en: 'Drinks', items: [
      ['ليمون بالنعناع', 'Mint lemonade', 'معصور ساعتها', 'Pressed to order', 35, 'juice', 2, 'DRINK', 'cold,light,popular', undefined, '#B9D24A'],
      ['مانجا فريش', 'Fresh mango', 'مانجا عويس', 'Local Ewais mango', 55, 'juice', 2, 'DRINK', 'cold,sweet', undefined, '#F59E2B'],
      ['كولا', 'Cola', 'كانز ساقعة', 'Ice cold can', 25, 'cola', 2, 'DRINK', 'cold'],
      ['شاي بالنعناع', 'Mint tea', 'كشري على أصوله', 'Proper loose-leaf', 20, 'tea', 2, 'DRINK', 'hot', [sugar]],
    ] },
  ],
  zones: [['المعادي', 'Maadi', 25, 100, 40], ['زهراء المعادي', 'Zahraa El Maadi', 35, 150, 50], ['حلوان', 'Helwan', 45, 200, 65]],
};

const LAYL: Shop = {
  slug: 'layl', ar: 'كافيه ليل', en: 'Layl Lounge', phone: '0233001122', mood: NIGHT,
  stations: [['البار', 'Bar'], ['الحلويات', 'Pastry'], ['المطبخ', 'Kitchen']],
  categories: [
    { ar: 'قهوة', en: 'Coffee', items: [
      ['قهوة تركي', 'Turkish coffee', 'بن محوج على الرمل', 'Spiced blend, brewed on sand', 40, 'coffee', 0, 'DRINK', 'hot,popular', [sugar]],
      ['لاتيه', 'Latte', 'إسبريسو دبل ولبن مخملي', 'Double shot, velvet milk', 75, 'latte', 0, 'DRINK', 'hot', [milk]],
      ['سبانش لاتيه', 'Spanish latte', 'ساقع بلبن مكثف', 'Iced, with condensed milk', 90, 'latte', 0, 'DRINK', 'cold,sweet,popular', [milk]],
      ['شاي مغربي', 'Moroccan tea', 'براد بالنعناع الأخضر', 'A pot with fresh mint', 45, 'tea', 0, 'DRINK', 'hot,light', [sugar]],
    ] },
    { ar: 'عصاير وموكتيلات', en: 'Juices & mocktails', items: [
      ['رمان ليل', 'Midnight pomegranate', 'رمان وتوت وصودا', 'Pomegranate, berries, soda', 85, 'juice', 0, 'DRINK', 'cold,new', undefined, '#8E1B3A'],
      ['باشون فروت', 'Passion cooler', 'باشون وليمون ونعناع', 'Passion fruit, lime, mint', 80, 'juice', 0, 'DRINK', 'cold,popular', undefined, '#F2A93B'],
      ['كولا', 'Cola', 'زجاجة ساقعة', 'Cold bottle', 35, 'cola', 0, 'DRINK', 'cold'],
    ] },
    { ar: 'حلويات', en: 'Desserts', items: [
      ['تشوكليت كيك', 'Molten chocolate cake', 'بقلب سايح', 'With a molten centre', 110, 'cake', 1, 'DESSERT', 'sweet,popular'],
      ['آيس كريم تلات بولات', 'Three scoops', 'فانيليا وفراولة وشوكولاتة', 'Vanilla, strawberry, chocolate', 75, 'icecream', 1, 'DESSERT', 'sweet,cold,vegetarian'],
      ['كنافة مانجا', 'Mango konafa', 'كنافة بالقشطة والمانجا', 'Cream konafa with mango', 105, 'konafa', 1, 'DESSERT', 'sweet,new'],
    ] },
    { ar: 'أكل خفيف', en: 'Bites', items: [
      ['بيتزا بيبروني', 'Pepperoni pizza', 'عجينة رفيعة مخمرة يومين', 'Thin two-day dough', 170, 'pizza', 2, 'MAIN', 'spicy,popular'],
      ['كلوب ساندوتش', 'Club sandwich', 'فراخ وجبنة وخضار', 'Chicken, cheese, greens', 135, 'sandwich', 2, 'MAIN', 'light'],
      ['بطاطس بالشيدر', 'Cheddar fries', 'صوص شيدر وهالابينو', 'Cheddar sauce and jalapeño', 80, 'fries', 2, 'SIDE', 'spicy,popular'],
      ['سلطة سيزر', 'Caesar salad', 'خس وبارميزان', 'Romaine and parmesan', 115, 'salad', 2, 'SIDE', 'light,cold'],
    ] },
  ],
  zones: [['الزمالك', 'Zamalek', 30, 150, 40], ['المهندسين', 'Mohandessin', 40, 150, 45]],
};

const STAFF: Array<[role: string, key: string, name: string]> = [
  ['OWNER', 'owner', 'الحاج سيد'], ['MANAGER', 'manager', 'منى'], ['CASHIER', 'cashier', 'كريم'],
  ['KITCHEN', 'kitchen', 'الشيف حسن'], ['WAITER', 'waiter', 'يوسف'], ['DRIVER', 'driver', 'محمود'],
];

async function seedShop(db: PrismaClient, shop: Shop, passwordHash: string) {
  const r = await db.restaurant.create({ data: { slug: shop.slug, nameAr: shop.ar, nameEn: shop.en, phone: shop.phone } });
  const restaurantId = r.id;
  const branch = await db.branch.create({ data: { restaurantId, name: 'الفرع الرئيسي' } });
  const roles = new Map<string, string>();
  for (const key of ROLE_KEYS) {
    const role = await db.role.create({
      data: { restaurantId, key, nameAr: ROLE_NAMES[key].ar, nameEn: ROLE_NAMES[key].en, permissions: DEFAULT_ROLE_PERMISSIONS[key] },
    });
    roles.set(key, role.id);
  }
  const users = new Map<string, string>();
  for (const [role, key, name] of STAFF) {
    const u = await db.user.create({
      data: { restaurantId, branchId: branch.id, roleId: roles.get(role)!, name, email: `${key}@${shop.slug}.demo`, passwordHash },
    });
    users.set(key, u.id);
  }
  for (let i = 1; i <= 12; i++)
    await db.table.create({
      data: {
        restaurantId, branchId: branch.id, label: String(i), seats: i % 3 === 0 ? 6 : 4, qrToken: uid(),
        area: i <= 8 ? 'الصالة' : 'التراس', waiterId: i <= 8 ? users.get('waiter') : null,
      },
    });
  const stations: string[] = [];
  for (const [nameAr, nameEn] of shop.stations) stations.push((await db.kitchenStation.create({ data: { restaurantId, nameAr, nameEn } })).id);

  const items: Array<{ id: string; nameAr: string; nameEn: string; price: number; stationId: string; art: Art }> = [];
  let seed = shop.slug.length;
  for (const [sort, cat] of shop.categories.entries()) {
    const c = await db.category.create({ data: { restaurantId, nameAr: cat.ar, nameEn: cat.en, sort } });
    for (const [i, row] of cat.items.entries()) {
      const [nameAr, nameEn, descAr, descEn, pounds, art, station, course, tags, groups = [], juice] = row;
      const image = await db.asset.create({
        data: { restaurantId, mime: 'image/svg+xml', bytes: new Uint8Array(Buffer.from(dishSvg(art, seed++, shop.mood, juice))) },
      });
      const item = await db.item.create({
        data: {
          restaurantId, categoryId: c.id, stationId: stations[station]!, nameAr, nameEn, descAr, descEn, price: pounds * 100,
          imageId: image.id, course, tags: tags.split(','), sort: i,
          modifierGroups: {
            create: groups.map((g, gi) => ({
              restaurantId, nameAr: g.ar, nameEn: g.en, minSelect: g.min, maxSelect: g.max, sort: gi,
              modifiers: { create: g.mods.map(([a, e, p], mi) => ({ restaurantId, nameAr: a, nameEn: e, price: p * 100, sort: mi })) },
            })),
          },
        },
      });
      items.push({ id: item.id, nameAr, nameEn, price: item.price, stationId: item.stationId, art });
    }
  }

  const zones = [];
  for (const [nameAr, nameEn, fee, minOrder, etaMin] of shop.zones)
    zones.push(await db.deliveryZone.create({ data: { restaurantId, nameAr, nameEn, fee: fee * 100, minOrder: minOrder * 100, etaMin } }));

  // Stock: [name, unit, quantity, low mark, cost per kg/litre/piece in pounds]
  const stock: Array<[string, string, number, number, number]> = [
    ['لحمة بقري', 'G', 25000, 4000, 420], ['فراخ', 'G', 20000, 3000, 130], ['رز', 'G', 30000, 5000, 35], ['عيش بلدي', 'PCS', 400, 80, 2],
    ['بطاطس', 'G', 40000, 6000, 18], ['لبن', 'ML', 20000, 3000, 40], ['بن', 'G', 5000, 800, 600], ['كانز كولا', 'PCS', 240, 48, 12],
  ];
  const ing = new Map<string, string>();
  for (const [name, unit, qty, low, cost] of stock)
    ing.set(name, (await db.ingredient.create({ data: { restaurantId, name, unit, stockQty: qty, lowAt: low, unitCost: cost * 100 } })).id);
  const uses: Partial<Record<Art, Array<[string, number]>>> = {
    kofta: [['لحمة بقري', 250], ['عيش بلدي', 2]], kebab: [['لحمة بقري', 250], ['عيش بلدي', 2]], chicken: [['فراخ', 550], ['رز', 150]],
    mixgrill: [['لحمة بقري', 300], ['فراخ', 200]], burger: [['لحمة بقري', 180], ['عيش بلدي', 1]], combo: [['لحمة بقري', 180], ['بطاطس', 200], ['كانز كولا', 1]],
    fries: [['بطاطس', 250]], koshari: [['رز', 180]], rice: [['رز', 150]], sandwich: [['عيش بلدي', 1], ['لحمة بقري', 120]],
    coffee: [['بن', 12]], latte: [['بن', 18], ['لبن', 220]], cola: [['كانز كولا', 1]],
  };
  for (const it of items)
    for (const [name, qty] of uses[it.art] ?? [])
      await db.recipe.create({ data: { restaurantId, itemId: it.id, ingredientId: ing.get(name)!, qty } });

  await db.coupon.create({ data: { restaurantId, code: 'AHLAN10', nameAr: 'خصم أول طلب', nameEn: 'Welcome 10%', type: 'PERCENT', value: 1000, minSubtotal: 10000 } });
  await db.coupon.create({ data: { restaurantId, code: 'LAMMA50', nameAr: 'خصم اللمة الكبيرة', nameEn: 'Big table offer', type: 'FIXED', value: 5000, minSubtotal: 80000, autoApply: true } });
  return { r, branchId: branch.id, items, users, zones };
}

/** A fortnight of finished orders so the reports have something to show. */
async function seedHistory(db: PrismaClient, shop: Awaited<ReturnType<typeof seedShop>>) {
  const { r, branchId, items } = shop;
  const tables = await db.table.findMany({ where: { restaurantId: r.id } });
  let number = 0;
  let k = 0;
  const pickItem = () => items[(k = (k * 31 + 17) % 1009) % items.length]!;
  for (let day = 14; day >= 1; day--) {
    for (let n = 0; n < 4 + ((day * 7) % 6); n++) {
      const at = new Date(Date.now() - day * 86_400_000);
      at.setUTCHours(10 + ((n * 3 + day) % 11), (n * 13) % 60, 0, 0);
      const lines = Array.from({ length: 1 + ((n + day) % 3) }, () => {
        const i = pickItem();
        return { ...i, qty: 1 + (k % 2), modifiersPrice: 0 };
      }).map((i) => ({ ...i, unitPrice: i.price }));
      const cancelled = (n + day) % 17 === 0;
      const bill = computeBill({ lines, type: 'DINE_IN', settings: r });
      await db.order.create({
        data: {
          restaurantId: r.id, branchId, number: ++number, type: 'DINE_IN', source: 'POS', status: cancelled ? 'CANCELLED' : 'PAID',
          tableId: tables[(n * 5 + day) % tables.length]!.id, idempotencyKey: uid(), serviceBps: r.serviceBps, vatBps: r.vatBps,
          ...bill, paid: cancelled ? 0 : bill.total, createdAt: at, acceptedAt: at, readyAt: new Date(at.getTime() + (9 + (n % 9)) * 60_000),
          completedAt: cancelled ? null : new Date(at.getTime() + 25 * 60_000), cancelReason: cancelled ? 'الزبون مشي' : null,
          items: { create: lines.map((l, sort) => ({ restaurantId: r.id, itemId: l.id, stationId: l.stationId, nameAr: l.nameAr, nameEn: l.nameEn, qty: l.qty, unitPrice: l.unitPrice, lineTotal: lineTotal(l), status: 'READY', sort })) },
          ...(!cancelled && { payments: { create: { restaurantId: r.id, amount: bill.total, method: n % 3 === 0 ? 'CARD' : 'CASH', createdAt: at } } }),
        },
      });
    }
  }
  await db.restaurant.update({ where: { id: r.id }, data: { orderSeq: number } });
}

export async function seed(db: PrismaClient, opts: { password?: string; history?: boolean } = {}) {
  const passwordHash = await bcrypt.hash(opts.password ?? 'tabliya123', 10);
  for (const shop of [LAMMA, LAYL]) {
    const s = await seedShop(db, shop, passwordHash);
    if (opts.history) await seedHistory(db, s);
  }
}

async function main() {
  const db = new PrismaClient();
  try {
    const ifEmpty = process.argv.includes('--if-empty');
    // Automatic seeding at boot creates accounts with a known password, so it must be asked for.
    if (ifEmpty && process.env.SEED_DEMO !== 'true') return;
    if (await db.restaurant.count()) {
      console.log('Database already has data; seed skipped.');
      return;
    }
    await seed(db, { password: process.env.DEMO_PASSWORD, history: true });
    console.log('Seeded demo restaurants "lamma" and "layl". Staff: <role>@lamma.demo / <role>@layl.demo');
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) void main();
