-- Enforce inventory invariants.
ALTER TABLE variants
  ADD CONSTRAINT variants_on_hand_nonnegative
    CHECK (on_hand >= 0) NOT VALID,
  ADD CONSTRAINT variants_reserved_within_stock
    CHECK (on_hand >= reserved) NOT VALID,
  ADD CONSTRAINT variants_low_stock_nonnegative
    CHECK (low_stock_at >= 0) NOT VALID;

-- Enforce order monetary invariants.
ALTER TABLE orders
  ADD CONSTRAINT orders_subtotal_nonnegative
    CHECK (subtotal_minor >= 0) NOT VALID,
  ADD CONSTRAINT orders_discount_nonnegative
    CHECK (discount_minor >= 0) NOT VALID,
  ADD CONSTRAINT orders_discount_within_subtotal
    CHECK (discount_minor <= subtotal_minor) NOT VALID,
  ADD CONSTRAINT orders_delivery_nonnegative
    CHECK (delivery_minor >= 0) NOT VALID,
  ADD CONSTRAINT orders_total_consistent
    CHECK (total_minor = subtotal_minor - discount_minor + delivery_minor) NOT VALID;

-- Enforce order item price invariants.
ALTER TABLE order_items
  ADD CONSTRAINT order_items_price_nonnegative
    CHECK (price_minor >= 0) NOT VALID,
  ADD CONSTRAINT order_items_cost_nonnegative
    CHECK (cost_minor IS NULL OR cost_minor >= 0) NOT VALID;

-- Validate existing records.
ALTER TABLE variants
  VALIDATE CONSTRAINT variants_on_hand_nonnegative,
  VALIDATE CONSTRAINT variants_reserved_within_stock,
  VALIDATE CONSTRAINT variants_low_stock_nonnegative;

ALTER TABLE orders
  VALIDATE CONSTRAINT orders_subtotal_nonnegative,
  VALIDATE CONSTRAINT orders_discount_nonnegative,
  VALIDATE CONSTRAINT orders_discount_within_subtotal,
  VALIDATE CONSTRAINT orders_delivery_nonnegative,
  VALIDATE CONSTRAINT orders_total_consistent;

ALTER TABLE order_items
  VALIDATE CONSTRAINT order_items_price_nonnegative,
  VALIDATE CONSTRAINT order_items_cost_nonnegative;
