const { SHOP_DOMAIN, SHOPIFY_ADMIN_TOKEN, WORKER_ORIGIN } = process.env;
if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(SHOP_DOMAIN || '') || !SHOPIFY_ADMIN_TOKEN) {
  throw new Error('Set SHOP_DOMAIN and SHOPIFY_ADMIN_TOKEN');
}
const origin = new URL(WORKER_ORIGIN || '');
if (origin.protocol !== 'https:' || origin.pathname !== '/') throw new Error('Set an HTTPS WORKER_ORIGIN');
const uri = new URL('/webhooks/shopify', origin).href;

async function graphql(query, variables) {
  const response = await fetch('https://' + SHOP_DOMAIN + '/admin/api/2026-10/graphql.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': SHOPIFY_ADMIN_TOKEN },
    body: JSON.stringify({ query, variables })
  });
  const result = await response.json();
  if (!response.ok || result.errors) throw new Error('Shopify GraphQL request failed');
  return result.data;
}

const topics = [
  ['ORDERS_PAID', ['id', 'updated_at', 'processed_at', 'financial_status', 'cancelled_at', 'test', 'line_items']],
  ['ORDERS_CANCELLED', ['id']],
  ['REFUNDS_CREATE', ['order_id']]
];
const existing = new Set();
let cursor = null;
do {
  const data = await graphql('query Subs($after: String) { webhookSubscriptions(first: 100, after: $after, topics: [ORDERS_PAID, ORDERS_CANCELLED, REFUNDS_CREATE]) { nodes { topic uri } pageInfo { hasNextPage endCursor } } }', { after: cursor });
  for (const sub of data.webhookSubscriptions.nodes) if (sub.uri === uri) existing.add(sub.topic);
  cursor = data.webhookSubscriptions.pageInfo.hasNextPage ? data.webhookSubscriptions.pageInfo.endCursor : null;
} while (cursor);

for (const [topic, includeFields] of topics) {
  if (existing.has(topic)) {
    console.log(topic + ': already registered');
    continue;
  }
  const data = await graphql('mutation Create($topic: WebhookSubscriptionTopic!, $input: WebhookSubscriptionInput!) { webhookSubscriptionCreate(topic: $topic, webhookSubscription: $input) { webhookSubscription { id } userErrors { field message } } }',
    { topic, input: { uri, format: 'JSON', includeFields } });
  const result = data.webhookSubscriptionCreate;
  if (result.userErrors.length || !result.webhookSubscription) throw new Error(JSON.stringify(result.userErrors));
  console.log(topic + ': registered');
}
