CREATE TABLE IF NOT EXISTS activity (
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  image TEXT NOT NULL,
  paid_at INTEGER NOT NULL,
  PRIMARY KEY (order_id, product_id)
);
CREATE INDEX IF NOT EXISTS activity_paid_at ON activity(paid_at DESC);
CREATE TABLE IF NOT EXISTS blocked_orders (
  order_id TEXT PRIMARY KEY,
  blocked_at INTEGER NOT NULL
);
