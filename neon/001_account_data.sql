CREATE SCHEMA IF NOT EXISTS chopfit;

CREATE TABLE IF NOT EXISTS chopfit.account_data (
  account_id text PRIMARY KEY CHECK (char_length(account_id) BETWEEN 1 AND 255),
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON SCHEMA chopfit FROM PUBLIC;
REVOKE ALL ON TABLE chopfit.account_data FROM PUBLIC;
