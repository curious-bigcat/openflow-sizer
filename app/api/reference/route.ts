/**
 * Reference data for the sizer: on-demand credit list prices by cloud / region / edition and the
 * Openflow connectors that are GA or in Public Preview. Both tables are refreshed by Snowflake tasks
 * every Monday 04:00 Australia/Sydney (TEMP.BSURESH.OPENFLOW_REFRESH_*_TASK).
 *
 * GET /api/reference
 */

import { snowflake } from '@/lib/snowflake';

export const dynamic = 'force-dynamic';

const PRICES_SQL = `
  SELECT CLOUD, REGION_NAME, EDITION, USD_PER_CREDIT, SOURCE_URL, REFRESHED_AT
  FROM TEMP.BSURESH.OPENFLOW_CREDIT_PRICES
  ORDER BY CLOUD, REGION_NAME, EDITION`;

const CONNECTORS_SQL = `
  SELECT NAME, CATEGORY, STATUS, DOC_URL, REFRESHED_AT
  FROM TEMP.BSURESH.OPENFLOW_CONNECTORS
  WHERE STATUS IN ('GA', 'PUBLIC_PREVIEW', 'CUSTOM_FLOW')
  ORDER BY CATEGORY, IFF(STATUS = 'CUSTOM_FLOW', 1, 0), NAME`;

// The tables change once a week (Monday 04:00 Sydney); a 1-hour cache picks that up promptly.
const TTL_MS = 60 * 60 * 1000;
let cache: { at: number; body: unknown } | null = null;

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));

export async function GET() {
  if (cache && Date.now() - cache.at < TTL_MS) return Response.json(cache.body);
  try {
    const [prices, connectors] = await Promise.all([
      snowflake.query<Row>(PRICES_SQL),
      snowflake.query<Row>(CONNECTORS_SQL),
    ]);
    const body = {
      prices: prices.rows.map((r) => ({
        cloud: String(r.CLOUD),
        region: String(r.REGION_NAME),
        edition: String(r.EDITION),
        usdPerCredit: Number(r.USD_PER_CREDIT),
      })),
      pricesSource: prices.rows[0] ? String(prices.rows[0].SOURCE_URL) : null,
      pricesRefreshedAt: prices.rows[0] ? iso(prices.rows[0].REFRESHED_AT) : null,
      connectors: connectors.rows.map((r) => ({
        name: String(r.NAME),
        category: String(r.CATEGORY),
        status: String(r.STATUS),
        docUrl: String(r.DOC_URL),
      })),
      connectorsRefreshedAt: connectors.rows[0] ? iso(connectors.rows[0].REFRESHED_AT) : null,
    };
    cache = { at: Date.now(), body };
    return Response.json(body);
  } catch (e) {
    console.error('Reference route error:', e);
    return Response.json({ error: 'Reference data unavailable' }, { status: 503 });
  }
}
