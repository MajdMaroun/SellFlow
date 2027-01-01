import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';

export async function adjustStock(
db: PoolClient,
businessId: string,
userId: string,
input: {
variantId: string;
change: number;
reason: string;
key: string;
},
) {
if (input.change === 0) {
throw new BadRequestException('Stock adjustment cannot be zero');
}

// Serialize requests using the same key within this business.
await db.query(
'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
[`${businessId}:${input.key}`],
);

// A retry must match the original adjustment.
const prior = (
await db.query(
`SELECT variant_id, previous_qty, new_qty, reason        FROM stock_movements        WHERE business_id=$1 AND idempotency_key=$2`,
[businessId, input.key],
)
).rows[0];

if (prior) {
const matches =
prior.variant_id === input.variantId &&
Number(prior.new_qty) - Number(prior.previous_qty) === input.change &&
prior.reason === input.reason;

if (!matches) {
  throw new BadRequestException(
    'Idempotency key was already used for a different adjustment',
  );
}

return { onHand: prior.new_qty };

}

const { rows } = await db.query(
'SELECT on_hand, reserved FROM variants WHERE id=$1 FOR UPDATE',
[input.variantId],
);

if (!rows[0]) {
throw new NotFoundException();
}

const onHand: number = rows[0].on_hand + input.change;

if (onHand < rows[0].reserved) {
throw new BadRequestException('Not enough available stock');
}

await db.query(
'UPDATE variants SET on_hand=$2 WHERE id=$1',
[input.variantId, onHand],
);

await db.query(
`INSERT INTO stock_movements (        business_id, variant_id, previous_qty, new_qty,        reason, user_id, idempotency_key      )      VALUES ($1,$2,$3,$4,$5,$6,$7)`,
[
businessId,
input.variantId,
rows[0].on_hand,
onHand,
input.reason,
userId,
input.key,
],
);

return { onHand };
}
