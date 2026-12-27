import { bad } from './util.js';

/**
 * Change a variant's stock and record the movement. Returns the new stock level.
 * Throws if the result would go negative (unless allowNegative).
 */
export async function moveStock(client, { variantId, change, type, reason, note, refType, refId, userId, at, allowNegative = false }) {
  const r = await client.query(
    'UPDATE variants SET stock = stock + $2 WHERE id = $1 RETURNING stock, sku',
    [variantId, change]
  );
  if (!r.rowCount) throw bad(`Variant ${variantId} not found`);
  const { stock, sku } = r.rows[0];
  if (stock < 0 && !allowNegative) throw bad(`Not enough stock for ${sku} (would be ${stock})`);
  await client.query(
    `INSERT INTO stock_movements (variant_id, qty_change, stock_after, move_type, reason, note, ref_type, ref_id, user_id, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, COALESCE($10, now()))`,
    [variantId, change, stock, type, reason ?? null, note ?? null, refType ?? null, refId ?? null, userId ?? null, at ?? null]
  );
  return stock;
}
