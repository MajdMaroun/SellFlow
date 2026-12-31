-- Enforce nonnegative stock movement quantities.
ALTER TABLE stock_movements
  ADD CONSTRAINT stock_movements_previous_qty_nonnegative
    CHECK (previous_qty >= 0) NOT VALID,
  ADD CONSTRAINT stock_movements_new_qty_nonnegative
    CHECK (new_qty >= 0) NOT VALID;

-- Enforce nonnegative document counters.
ALTER TABLE invoice_counters
  ADD CONSTRAINT invoice_counters_last_nonnegative
    CHECK (last >= 0) NOT VALID;

ALTER TABLE order_counters
  ADD CONSTRAINT order_counters_last_nonnegative
    CHECK (last >= 0) NOT VALID;

-- Courier-held payments must represent positive collections, not refunds.
ALTER TABLE payments
  ADD CONSTRAINT payments_courier_amount_positive
    CHECK (NOT held_by_courier OR amount_minor > 0) NOT VALID;

-- Validate existing records.
ALTER TABLE stock_movements
  VALIDATE CONSTRAINT stock_movements_previous_qty_nonnegative,
  VALIDATE CONSTRAINT stock_movements_new_qty_nonnegative;

ALTER TABLE invoice_counters
  VALIDATE CONSTRAINT invoice_counters_last_nonnegative;

ALTER TABLE order_counters
  VALIDATE CONSTRAINT order_counters_last_nonnegative;

ALTER TABLE payments
  VALIDATE CONSTRAINT payments_courier_amount_positive;
