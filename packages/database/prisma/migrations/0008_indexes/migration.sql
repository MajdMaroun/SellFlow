-- Index foreign-key columns used for user-related lookups and joins.

CREATE INDEX audit_logs_actor_id_idx
  ON audit_logs (actor_id)
  WHERE actor_id IS NOT NULL;

CREATE INDEX order_history_user_id_idx
  ON order_history (user_id);

CREATE INDEX order_items_business_id_variant_id_idx
  ON order_items (business_id, variant_id);

CREATE INDEX payments_user_id_idx
  ON payments (user_id);

CREATE INDEX stock_movements_user_id_idx
  ON stock_movements (user_id);