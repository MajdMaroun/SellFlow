-- Only courier-held payments can be marked as remitted.
ALTER TABLE payments
  ADD CONSTRAINT payments_remittance_requires_courier
  CHECK (
    remitted_at IS NULL OR held_by_courier = true
  );