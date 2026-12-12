CREATE TABLE vip_boat_migrations (version integer PRIMARY KEY);
CREATE TABLE vip_boat_records (
  key text COLLATE "C" PRIMARY KEY, payload jsonb NOT NULL,
  revision integer NOT NULL CHECK (revision > 0)
);
CREATE TABLE vip_boat_deliveries (
  lead text NOT NULL, channel text NOT NULL, state text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0, due bigint NOT NULL DEFAULT 0, token text,
  PRIMARY KEY (lead, channel), CHECK (state IN ('pending','sending','sent','failed'))
);
CREATE INDEX vip_boat_delivery_due ON vip_boat_deliveries (due, lead, channel)
  WHERE state IN ('pending','sending');
