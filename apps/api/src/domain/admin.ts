import { Injectable } from '@nestjs/common';
import type * as C from '@tabliya/contracts';
import {
  categoryInput, couponInput, ingredientInput, itemInput, settingsInput, stationInput, stockInput, tableInput, uid, userInput, zoneInput,
} from '@tabliya/contracts';
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import { audit } from '../core/audit';
import type { Staff } from '../core/auth';
import { AppError, conflict, invalid, notFound } from '../core/errors';
import { Notify } from '../core/notify';
import { Db, Tx } from '../core/prisma';
import { Realtime } from '../core/realtime';
import { costOf } from './inventory';
import { categoryView, itemInclude, itemView, zoneView } from './views';

type Out<S extends z.ZodTypeAny> = z.output<S>;

export const sniffImage = (b: Buffer): string | null => {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
};

@Injectable()
export class AdminService {
  constructor(private readonly db: Db, private readonly rt: Realtime, private readonly notify: Notify) {}

  private menuChanged(rid: string) {
    this.rt.change(rid, 'menu', ['menu']);
  }

  /** Throws 404 unless the row belongs to this restaurant. */
  private async own(model: 'category' | 'item' | 'kitchenStation' | 'deliveryZone' | 'table' | 'ingredient' | 'coupon' | 'user' | 'role', rid: string, id: string) {
    const delegate = this.db[model] as unknown as { count(a: { where: object }): Promise<number> };
    if (!(await delegate.count({ where: { id, restaurantId: rid } }))) throw notFound();
  }

  // ---------- menu ----------

  async saveCategory(by: Staff, data: Out<typeof categoryInput>, id?: string) {
    if (id) await this.own('category', by.rid, id);
    const c = id
      ? await this.db.category.update({ where: { id }, data })
      : await this.db.category.create({ data: { ...data, restaurantId: by.rid } });
    this.menuChanged(by.rid);
    return categoryView(c);
  }

  async deleteCategory(by: Staff, id: string) {
    await this.own('category', by.rid, id);
    if (await this.db.item.count({ where: { categoryId: id, restaurantId: by.rid } }))
      throw conflict('in_use', 'القسم فيه أصناف، انقلها أو اخفي القسم', 'The category has items');
    await this.db.category.delete({ where: { id } });
    this.menuChanged(by.rid);
    return { ok: true };
  }

  async saveItem(by: Staff, data: Out<typeof itemInput>, id?: string) {
    const rid = by.rid;
    await this.own('category', rid, data.categoryId);
    await this.own('kitchenStation', rid, data.stationId);
    if (data.imageId && !(await this.db.asset.count({ where: { id: data.imageId, restaurantId: rid } }))) throw notFound();
    const before = id ? await this.db.item.findFirst({ where: { id, restaurantId: rid } }) : null;
    if (id && !before) throw notFound();
    const { modifierGroups, ...fields } = data;
    const groups = {
      create: modifierGroups.map((g, sort) => ({
        restaurantId: rid, nameAr: g.nameAr, nameEn: g.nameEn, minSelect: g.minSelect, maxSelect: g.maxSelect, sort,
        modifiers: { create: g.modifiers.map((m, i) => ({ restaurantId: rid, nameAr: m.nameAr, nameEn: m.nameEn, price: m.price, sort: i })) },
      })),
    };
    const item = await this.db.tx(async (tx) => {
      if (id) await tx.modifierGroup.deleteMany({ where: { itemId: id, restaurantId: rid } });
      const saved = id
        ? await tx.item.update({ where: { id }, data: { ...fields, modifierGroups: groups }, include: itemInclude })
        : await tx.item.create({ data: { ...fields, restaurantId: rid, modifierGroups: groups }, include: itemInclude });
      if (before && before.price !== saved.price)
        await audit(tx, by, 'item.price', 'Item', saved.id, { name: saved.nameAr, from: before.price, to: saved.price });
      return saved;
    });
    this.menuChanged(rid);
    return itemView(item);
  }

  /** Items are hidden rather than deleted so reports keep their history. */
  async removeItem(by: Staff, id: string) {
    await this.own('item', by.rid, id);
    await this.db.item.update({ where: { id }, data: { active: false } });
    await audit(this.db, by, 'item.hide', 'Item', id);
    this.menuChanged(by.rid);
    return { ok: true };
  }

  async setAvailability(by: Staff, id: string, available: boolean) {
    const item = await this.db.item.findFirst({ where: { id, restaurantId: by.rid } });
    if (!item) throw notFound();
    if (item.available !== available) {
      await this.db.item.update({ where: { id }, data: { available } });
      await audit(this.db, by, available ? 'item.back' : 'item.soldout', 'Item', id, { name: item.nameAr });
      this.menuChanged(by.rid);
      await this.notify.send(by.rid, ['cashier', 'kitchen'], available ? 'item.back' : 'item.soldout', {
        itemAr: item.nameAr, itemEn: item.nameEn,
      });
    }
    return { ok: true };
  }

  async upload(rid: string, buffer: Buffer) {
    const mime = sniffImage(buffer);
    if (!mime) throw invalid('bad_image', 'الصورة لازم JPG أو PNG أو WebP', 'Use a JPG, PNG or WebP image');
    if ((await this.db.asset.count({ where: { restaurantId: rid } })) >= 500)
      throw conflict('too_many_images', 'وصلت لأقصى عدد صور', 'Image limit reached');
    const a = await this.db.asset.create({ data: { restaurantId: rid, mime, bytes: new Uint8Array(buffer) } });
    return { id: a.id };
  }

  // ---------- stations, zones, tables ----------

  stations(rid: string) {
    return this.db.kitchenStation.findMany({ where: { restaurantId: rid }, select: { id: true, nameAr: true, nameEn: true }, orderBy: { id: 'asc' } });
  }
  async saveStation(by: Staff, data: Out<typeof stationInput>, id?: string) {
    if (id) await this.own('kitchenStation', by.rid, id);
    const s = id
      ? await this.db.kitchenStation.update({ where: { id }, data })
      : await this.db.kitchenStation.create({ data: { ...data, restaurantId: by.rid } });
    return { id: s.id, nameAr: s.nameAr, nameEn: s.nameEn };
  }

  async zones(rid: string, onlyActive = false) {
    const z = await this.db.deliveryZone.findMany({ where: { restaurantId: rid, ...(onlyActive && { active: true }) }, orderBy: { fee: 'asc' } });
    return z.map(zoneView);
  }
  async saveZone(by: Staff, data: Out<typeof zoneInput>, id?: string) {
    if (id) await this.own('deliveryZone', by.rid, id);
    const z = id
      ? await this.db.deliveryZone.update({ where: { id }, data })
      : await this.db.deliveryZone.create({ data: { ...data, restaurantId: by.rid } });
    return zoneView(z);
  }
  async deleteZone(by: Staff, id: string) {
    await this.own('deliveryZone', by.rid, id);
    // Keep the row for past orders.
    await this.db.deliveryZone.update({ where: { id }, data: { active: false } });
    return { ok: true };
  }

  async tables(rid: string) {
    const rows = await this.db.table.findMany({ where: { restaurantId: rid } });
    const collator = new Intl.Collator('en', { numeric: true });
    return rows
      .sort((a, b) => collator.compare(a.label, b.label))
      .map((t) => ({ id: t.id, label: t.label, seats: t.seats, area: t.area, waiterId: t.waiterId, active: t.active, qrToken: t.qrToken }));
  }
  private async checkWaiter(rid: string, waiterId?: string | null) {
    if (waiterId) await this.own('user', rid, waiterId);
  }
  async saveTable(by: Staff, data: Out<typeof tableInput>, id?: string) {
    await this.checkWaiter(by.rid, data.waiterId);
    if (id) await this.own('table', by.rid, id);
    const branch = await this.db.branch.findFirstOrThrow({ where: { restaurantId: by.rid }, orderBy: { id: 'asc' } });
    const t = id
      ? await this.db.table.update({ where: { id }, data })
      : await this.db.table.create({ data: { ...data, restaurantId: by.rid, branchId: branch.id, qrToken: uid() } });
    this.rt.change(by.rid, 'floor', ['staff']);
    return { id: t.id };
  }
  async rotateQr(by: Staff, id: string) {
    await this.own('table', by.rid, id);
    const t = await this.db.table.update({ where: { id }, data: { qrToken: uid() } });
    await audit(this.db, by, 'table.rotateQr', 'Table', id, { label: t.label });
    return { qrToken: t.qrToken };
  }
  async deleteTable(by: Staff, id: string) {
    await this.own('table', by.rid, id);
    if (await this.db.tableSession.count({ where: { tableId: id, status: 'OPEN', orders: { some: {} } } }))
      throw conflict('in_use', 'الترابيزة عليها طلبات', 'The table has open orders');
    await this.db.table.update({ where: { id }, data: { active: false, qrToken: uid() } });
    this.rt.change(by.rid, 'floor', ['staff']);
    return { ok: true };
  }

  // ---------- staff and roles ----------

  async users(rid: string): Promise<C.StaffUser[]> {
    const rows = await this.db.user.findMany({ where: { restaurantId: rid }, include: { role: true }, orderBy: { name: 'asc' } });
    return rows.map((u) => ({
      id: u.id, name: u.name, email: u.email, phone: u.phone, roleId: u.roleId, roleKey: u.role.key, stationId: u.stationId, active: u.active,
    }));
  }

  async saveUser(by: Staff, data: Out<typeof userInput>, id?: string) {
    const rid = by.rid;
    const role = await this.db.role.findFirst({ where: { id: data.roleId, restaurantId: rid } });
    if (!role) throw notFound();
    if (data.stationId) await this.own('kitchenStation', rid, data.stationId);
    const current = id ? await this.db.user.findFirst({ where: { id, restaurantId: rid }, include: { role: true } }) : null;
    if (id && !current) throw notFound();
    if (!id && !data.password) throw invalid('password_required', 'اكتب كلمة سر', 'A password is required');
    // Only an owner may create or change owners.
    if ((role.key === 'OWNER' || current?.role.key === 'OWNER') && by.roleKey !== 'OWNER')
      throw new AppError(403, 'owner_only', 'المالك بس يقدر يعدل على المالك', 'Only an owner can manage owners');
    if (current?.role.key === 'OWNER' && (role.key !== 'OWNER' || !data.active)) {
      const owners = await this.db.user.count({ where: { restaurantId: rid, active: true, role: { key: 'OWNER' } } });
      if (owners <= 1) throw conflict('last_owner', 'لازم يفضل مالك واحد على الأقل', 'Keep at least one active owner');
    }
    const { password, ...rest } = data;
    const fields = {
      name: rest.name, email: rest.email, phone: rest.phone ?? '', roleId: role.id, stationId: rest.stationId ?? null, active: rest.active,
      ...(password && { passwordHash: await bcrypt.hash(password, 10) }),
    };
    const branch = await this.db.branch.findFirstOrThrow({ where: { restaurantId: rid }, orderBy: { id: 'asc' } });
    const revoke = !!current && (!!password || !data.active || current.roleId !== role.id);
    const user = id
      ? await this.db.user.update({ where: { id }, data: { ...fields, ...(revoke && { tokenVersion: { increment: 1 } }) } })
      : await this.db.user.create({ data: { ...fields, passwordHash: fields.passwordHash!, restaurantId: rid, branchId: branch.id } });
    await audit(this.db, by, id ? 'user.update' : 'user.create', 'User', user.id, { name: user.name, role: role.key, active: user.active });
    if (revoke) this.rt.kick(rid, user.id);
    return { id: user.id };
  }

  async roles(rid: string): Promise<C.RoleView[]> {
    const rows = await this.db.role.findMany({ where: { restaurantId: rid } });
    return rows.map((r) => ({ id: r.id, key: r.key, nameAr: r.nameAr, nameEn: r.nameEn, permissions: r.permissions as C.Permission[] }));
  }
  async saveRole(by: Staff, id: string, permissions: C.Permission[]) {
    const role = await this.db.role.findFirst({ where: { id, restaurantId: by.rid } });
    if (!role) throw notFound();
    if (role.key === 'OWNER') throw conflict('owner_role', 'صلاحيات المالك ثابتة', 'Owner permissions are fixed');
    await this.db.role.update({ where: { id }, data: { permissions: [...new Set(permissions)] } });
    await audit(this.db, by, 'role.update', 'Role', id, { role: role.key, permissions });
    for (const u of await this.db.user.findMany({ where: { roleId: id }, select: { id: true } })) this.rt.kick(by.rid, u.id);
    return { ok: true };
  }

  // ---------- inventory ----------

  async ingredients(rid: string) {
    const rows = await this.db.ingredient.findMany({ where: { restaurantId: rid }, orderBy: { name: 'asc' } });
    return rows.map((i) => ({ id: i.id, name: i.name, unit: i.unit as C.Unit, stockQty: i.stockQty, lowAt: i.lowAt, unitCost: i.unitCost }));
  }
  async saveIngredient(by: Staff, data: Out<typeof ingredientInput>, id?: string) {
    if (id) await this.own('ingredient', by.rid, id);
    const i = id
      ? await this.db.ingredient.update({ where: { id }, data })
      : await this.db.ingredient.create({ data: { ...data, restaurantId: by.rid } });
    return { id: i.id };
  }
  async deleteIngredient(by: Staff, id: string) {
    await this.own('ingredient', by.rid, id);
    if (await this.db.stockMovement.count({ where: { ingredientId: id } }))
      throw conflict('in_use', 'الخامة ليها حركة مخزون، مينفعش تتمسح', 'The ingredient has stock history');
    await this.db.ingredient.delete({ where: { id } });
    return { ok: true };
  }

  async moveStock(by: Staff, id: string, m: Out<typeof stockInput>) {
    await this.own('ingredient', by.rid, id);
    if (m.type !== 'ADJUST' && m.qty <= 0) throw invalid('bad_qty', 'اكتب كمية أكبر من صفر', 'Enter a quantity above zero');
    const delta = m.type === 'WASTE' ? -m.qty : m.qty;
    await this.db.tx(async (tx) => {
      const i = await tx.ingredient.update({ where: { id }, data: { stockQty: { increment: delta } } });
      await tx.stockMovement.create({
        data: {
          restaurantId: by.rid, ingredientId: id, delta, reason: m.type, userId: by.userId, note: m.note ?? '',
          cost: costOf(i.unit, i.unitCost, Math.abs(delta)),
        },
      });
      await audit(tx, by, `stock.${m.type.toLowerCase()}`, 'Ingredient', id, { name: i.name, qty: delta, note: m.note ?? '' });
    });
    this.rt.change(by.rid, 'stock', ['staff']);
    return { ok: true };
  }

  async movements(rid: string) {
    const rows = await this.db.stockMovement.findMany({
      where: { restaurantId: rid }, orderBy: { createdAt: 'desc' }, take: 100, include: { ingredient: true },
    });
    return rows.map((m) => ({ id: m.id, name: m.ingredient.name, unit: m.ingredient.unit, delta: m.delta, reason: m.reason, note: m.note, at: m.createdAt.toISOString() }));
  }

  async recipe(rid: string, itemId: string) {
    await this.own('item', rid, itemId);
    return this.db.recipe.findMany({ where: { restaurantId: rid, itemId }, select: { ingredientId: true, qty: true } });
  }
  async saveRecipe(by: Staff, itemId: string, lines: C.RecipeLine[]) {
    await this.own('item', by.rid, itemId);
    const unique = new Map(lines.map((l) => [l.ingredientId, l.qty]));
    const found = await this.db.ingredient.count({ where: { restaurantId: by.rid, id: { in: [...unique.keys()] } } });
    if (found !== unique.size) throw notFound();
    await this.db.tx(async (tx) => {
      await tx.recipe.deleteMany({ where: { restaurantId: by.rid, itemId } });
      await tx.recipe.createMany({ data: [...unique].map(([ingredientId, qty]) => ({ restaurantId: by.rid, itemId, ingredientId, qty })) });
    });
    return { ok: true };
  }

  // ---------- coupons ----------

  async coupons(rid: string): Promise<C.CouponView[]> {
    const rows = await this.db.coupon.findMany({ where: { restaurantId: rid }, orderBy: { code: 'asc' } });
    return rows.map((c) => ({
      id: c.id, code: c.code, nameAr: c.nameAr, nameEn: c.nameEn, type: c.type as 'PERCENT' | 'FIXED', value: c.value,
      minSubtotal: c.minSubtotal, maxUses: c.maxUses, usedCount: c.usedCount, autoApply: c.autoApply, active: c.active,
      endsAt: c.endsAt?.toISOString() ?? null,
    }));
  }
  async saveCoupon(by: Staff, data: Out<typeof couponInput>, id?: string) {
    if (id) await this.own('coupon', by.rid, id);
    const fields = { ...data, endsAt: data.endsAt ? new Date(data.endsAt) : null, maxUses: data.maxUses ?? null };
    const c = id
      ? await this.db.coupon.update({ where: { id }, data: fields })
      : await this.db.coupon.create({ data: { ...fields, restaurantId: by.rid } });
    await audit(this.db, by, id ? 'coupon.update' : 'coupon.create', 'Coupon', c.id, { code: c.code, value: c.value });
    return { id: c.id };
  }
  async deleteCoupon(by: Staff, id: string) {
    await this.own('coupon', by.rid, id);
    await this.db.coupon.delete({ where: { id } });
    await audit(this.db, by, 'coupon.delete', 'Coupon', id);
    return { ok: true };
  }

  // ---------- settings and logs ----------

  async settings(rid: string, tx: Tx = this.db): Promise<C.Settings> {
    const r = await tx.restaurant.findUniqueOrThrow({ where: { id: rid } });
    return {
      slug: r.slug, nameAr: r.nameAr, nameEn: r.nameEn, phone: r.phone, serviceBps: r.serviceBps, vatBps: r.vatBps,
      lateAfterMin: r.lateAfterMin, autoAcceptVerified: r.autoAcceptVerified, cancelAlertCount: r.cancelAlertCount,
    };
  }
  async saveSettings(by: Staff, data: Out<typeof settingsInput>) {
    await this.db.restaurant.update({ where: { id: by.rid }, data });
    await audit(this.db, by, 'settings.update', 'Restaurant', by.rid, data);
    this.menuChanged(by.rid);
    return this.settings(by.rid);
  }

  async auditLog(rid: string): Promise<C.AuditEntry[]> {
    const rows = await this.db.auditLog.findMany({ where: { restaurantId: rid }, orderBy: { at: 'desc' }, take: 200 });
    return rows.map((a) => ({
      id: a.id, userName: a.userName, action: a.action, entity: a.entity, entityId: a.entityId,
      data: a.data as Record<string, unknown>, at: a.at.toISOString(),
    }));
  }

  async ratings(rid: string) {
    const rows = await this.db.rating.findMany({ where: { restaurantId: rid }, orderBy: { createdAt: 'desc' }, take: 100, include: { order: true } });
    return rows.map((r) => ({ id: r.id, stars: r.stars, comment: r.comment, orderNumber: r.order.number, at: r.createdAt.toISOString() }));
  }
}
