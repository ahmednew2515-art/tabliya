import { Injectable } from '@nestjs/common';
import type { LineInput, Menu } from '@tabliya/contracts';
import { invalid, notFound } from '../core/errors';
import { Db, Tx } from '../core/prisma';
import { categoryView, itemInclude, itemView, restaurantView } from './views';

export interface PricedLine {
  itemId: string; stationId: string; nameAr: string; nameEn: string; qty: number; unitPrice: number; modifiersPrice: number;
  modifierIds: string[]; modifiers: Array<{ nameAr: string; nameEn: string; price: number }>; note: string; guestName: string;
}

@Injectable()
export class MenuService {
  constructor(private readonly db: Db) {}

  async restaurantBySlug(slug: string) {
    const r = await this.db.restaurant.findUnique({ where: { slug } });
    if (!r) throw notFound('المطعم مش موجود', 'Restaurant not found');
    return r;
  }

  /** Customers see only active items; staff screens also get inactive ones. */
  async menu(restaurantId: string, staff = false): Promise<Menu> {
    const only = staff ? {} : { active: true };
    const [r, categories, items] = await Promise.all([
      this.db.restaurant.findUniqueOrThrow({ where: { id: restaurantId } }),
      this.db.category.findMany({ where: { restaurantId, ...only }, orderBy: [{ sort: 'asc' }, { nameAr: 'asc' }] }),
      this.db.item.findMany({ where: { restaurantId, ...only }, include: itemInclude, orderBy: [{ sort: 'asc' }, { nameAr: 'asc' }] }),
    ]);
    const cats = new Set(categories.map((c) => c.id));
    return {
      restaurant: restaurantView(r),
      categories: categories.map(categoryView),
      items: items.filter((i) => cats.has(i.categoryId)).map(itemView),
    };
  }

  /** Resolves lines against the database. Prices always come from here, never from the client. */
  async price(tx: Tx, restaurantId: string, lines: Array<LineInput & { guestName?: string }>): Promise<PricedLine[]> {
    const items = await tx.item.findMany({
      where: { restaurantId, id: { in: lines.map((l) => l.itemId) }, active: true, category: { active: true } },
      include: itemInclude,
    });
    const byId = new Map(items.map((i) => [i.id, i]));
    return lines.map((l) => {
      const item = byId.get(l.itemId);
      if (!item) throw invalid('item_unavailable', 'صنف مش متاح في المنيو', 'An item is not on the menu');
      if (!item.available) throw invalid('sold_out', `«${item.nameAr}» خلص`, `"${item.nameEn}" is sold out`);
      const chosen = [...new Set(l.modifierIds ?? [])];
      const all = item.modifierGroups.flatMap((g) => g.modifiers);
      if (chosen.some((id) => !all.some((m) => m.id === id && m.available)))
        throw invalid('bad_modifier', `إضافة مش متاحة على «${item.nameAr}»`, `An option on "${item.nameEn}" is unavailable`);
      for (const g of item.modifierGroups) {
        const n = g.modifiers.filter((m) => chosen.includes(m.id)).length;
        if (n < g.minSelect || n > g.maxSelect)
          throw invalid('modifier_count', `راجع اختيارات «${g.nameAr}» في «${item.nameAr}»`, `Check "${g.nameEn}" on "${item.nameEn}"`);
      }
      const mods = all.filter((m) => chosen.includes(m.id));
      return {
        itemId: item.id, stationId: item.stationId, nameAr: item.nameAr, nameEn: item.nameEn, qty: l.qty,
        unitPrice: item.price, modifiersPrice: mods.reduce((s, m) => s + m.price, 0), modifierIds: chosen,
        modifiers: mods.map((m) => ({ nameAr: m.nameAr, nameEn: m.nameEn, price: m.price })),
        note: l.note ?? '', guestName: l.guestName ?? '',
      };
    });
  }
}
