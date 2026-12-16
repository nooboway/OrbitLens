CREATE TABLE IF NOT EXISTS orbit.responses(
 merchant text REFERENCES orbit.sources(name), buyer text REFERENCES orbit.sources(name),
 trace uuid NOT NULL, body jsonb NOT NULL, received timestamptz DEFAULT now(),
 PRIMARY KEY (merchant,buyer,trace), CHECK (merchant <> buyer)
);
ALTER TABLE orbit.responses ENABLE ROW LEVEL SECURITY;
