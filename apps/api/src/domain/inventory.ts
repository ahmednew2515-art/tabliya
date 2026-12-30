import { Injectable } from '@nestjs/common';
import { Notify } from '../core/notify';
import { Db, Tx } from '../core/prisma';

export const costOf = (unit: string, unitCost: number, qty: number) => Math.round((qty * unitCost) / (unit === 'PCS' ? 1 : 1000));

@Injectable()
export class InventoryService {
  constructor(private readonly db: Db, private readonly notify: Notify) {}

  /** Deducts recipe quantities. Returns names of ingredients that just crossed their low mark. */
  async consume(tx: Tx, rid: string, orderId: string): Promise<string[]> {
    const items = await tx.orderItem.findMany({ where: { restaurantId: rid, orderId } });
    const recipes = await tx.recipe.findMany({ where: { restaurantId: rid, itemId: { in: items.map((i) => i.itemId) } } });
    const need = new Map<string, number>();
    for (const i of items)
      for (const r of recipes.filter((r) => r.itemId === i.itemId)) need.set(r.ingredientId, (need.get(r.ingredientId) ?? 0) + r.qty * i.qty);
    const low: string[] = [];
    for (const [ingredientId, qty] of [...need].sort()) {
      const ing = await tx.ingredient.update({ where: { id: ingredientId }, data: { stockQty: { decrement: qty } } });
      await tx.stockMovement.create({
        data: { restaurantId: rid, ingredientId, orderId, delta: -qty, reason: 'SALE', cost: costOf(ing.unit, ing.unitCost, qty) },
      });
      if (ing.stockQty <= ing.lowAt && ing.stockQty + qty > ing.lowAt) low.push(ing.name);
    }
    return low;
  }

  /** Order cancelled before cooking started: put everything back. */
  async restock(tx: Tx, rid: string, orderId: string) {
    const moves = await tx.stockMovement.findMany({ where: { restaurantId: rid, orderId, reason: 'SALE' } });
    for (const m of moves) {
      await tx.ingredient.update({ where: { id: m.ingredientId }, data: { stockQty: { increment: -m.delta } } });
      await tx.stockMovement.create({
        data: { restaurantId: rid, ingredientId: m.ingredientId, orderId, delta: -m.delta, reason: 'RETURN', cost: -m.cost },
      });
    }
  }

  /** Cancelled after cooking started: the ingredients are gone, so count them as waste. */
  async markWasted(tx: Tx, rid: string, orderId: string) {
    await tx.stockMovement.updateMany({ where: { restaurantId: rid, orderId, reason: 'SALE' }, data: { reason: 'WASTE' } });
  }

  async alertLow(rid: string, names: string[]) {
    for (const name of names) await this.notify.send(rid, ['managers'], 'stock.low', { name });
  }
}
