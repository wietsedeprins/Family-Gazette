-- Nothing in the product could order a print before, but tests may have left some. They hold no
-- recipient and no person who ordered, so they cannot become orders of this sprint.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM print_orders) THEN
    RAISE EXCEPTION 'print_orders holds rows that no version of the product made. Look at them first.';
  END IF;
END $$;

ALTER TABLE print_orders
  -- What people call an order. The id stays for addresses.
  ADD COLUMN number integer GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  -- Checked at the end, because a family that goes takes both its recipients and its orders along.
  ADD COLUMN recipient_id uuid NOT NULL REFERENCES recipients(id) DEFERRABLE INITIALLY DEFERRED,
  ADD COLUMN ordered_by uuid NOT NULL REFERENCES users(id),
  ADD COLUMN copies integer NOT NULL DEFAULT 1 CHECK (copies BETWEEN 1 AND 20),
  -- Goes up when a printer refused, because that printer would answer the same key the same way.
  ADD COLUMN submission integer NOT NULL DEFAULT 1 CHECK (submission > 0),
  ADD COLUMN failure text CHECK (failure IN ('unavailable','rejected','invalid')),
  ADD COLUMN package_key text,
  ADD COLUMN carrier text,
  ADD COLUMN tracking_url text CHECK (tracking_url LIKE 'https://%'),
  ADD COLUMN notify boolean NOT NULL DEFAULT true,
  ADD COLUMN notified_status text,
  ADD COLUMN checked_at timestamptz,
  ADD COLUMN submitted_at timestamptz,
  ADD COLUMN printed_at timestamptz,
  ADD COLUMN shipped_at timestamptz,
  ADD COLUMN delivered_at timestamptz,
  ADD CONSTRAINT print_orders_status CHECK (status IN
    ('queued','submitted','printing','printed','shipped','delivered','failed','cancelled')),
  ADD CONSTRAINT print_orders_failed CHECK ((status = 'failed') = (failure IS NOT NULL)),
  ADD CONSTRAINT print_orders_mode CHECK ((production_mode = 'in_house') = (provider = 'in_house')),
  -- A family that goes takes its orders along, as it does its editions.
  DROP CONSTRAINT print_orders_edition_id_fkey,
  ADD CONSTRAINT print_orders_edition_id_fkey FOREIGN KEY (edition_id)
    REFERENCES editions(id) ON DELETE CASCADE;

CREATE INDEX idx_print_orders_edition ON print_orders(edition_id);
CREATE INDEX idx_print_orders_recipient ON print_orders(recipient_id);
-- Two relatives who order the same gazette for the same person get one.
CREATE UNIQUE INDEX uq_print_orders_open ON print_orders(edition_id, recipient_id)
  WHERE status NOT IN ('delivered','cancelled');

CREATE FUNCTION keep_shipping_address() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The address of a print order never changes.';
END $$;
CREATE TRIGGER keep_shipping_address BEFORE UPDATE OF shipping_address_snapshot ON print_orders
  FOR EACH ROW WHEN (NEW.shipping_address_snapshot IS DISTINCT FROM OLD.shipping_address_snapshot)
  EXECUTE FUNCTION keep_shipping_address();

-- Every message of another company that was handled, so that the same one does nothing twice.
CREATE TABLE webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);
