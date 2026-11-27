/**
 * Reference data shared by the sizer UI: credit list prices by cloud / region / edition and the
 * Openflow connectors in GA or Public Preview. Served by /api/reference from tables a Snowflake task
 * refreshes every Monday 04:00 Australia/Sydney. FALLBACK_* is a snapshot used only if that API is
 * unreachable (for example the app's role lost its grant).
 */

export type ConnectorCategory = 'CDC' | 'NON_CDC' | 'SAAS_API' | 'FILES';
export type ConnectorStatus = 'GA' | 'PUBLIC_PREVIEW' | 'CUSTOM_FLOW';

export interface PriceRow {
  cloud: string;
  region: string;
  edition: string;
  usdPerCredit: number;
}

export interface ConnectorRow {
  name: string;
  category: ConnectorCategory;
  status: ConnectorStatus;
  docUrl: string;
}

export interface ReferenceData {
  prices: PriceRow[];
  pricesSource: string | null;
  pricesRefreshedAt: string | null;
  connectors: ConnectorRow[];
  connectorsRefreshedAt: string | null;
  /** True when the live API failed and the built-in snapshot is in use. */
  fallback?: boolean;
}

export const EDITION_ORDER = ['Standard', 'Enterprise', 'Business Critical', 'Virtual Private Snowflake'];

const DOCS = 'https://docs.snowflake.com/en/user-guide/data-integration/openflow/connectors';
const c = (name: string, category: ConnectorCategory, slug: string): ConnectorRow => ({
  name,
  category,
  status: 'GA',
  docUrl: `${DOCS}/${slug}/about`,
});

/** Snapshot of the 26 Nov 2026 load, so the app stays usable if the live API is down. */
export const FALLBACK_REFERENCE: ReferenceData = {
  prices: [
    { cloud: 'AWS', region: 'US West (Oregon)', edition: 'Standard', usdPerCredit: 2 },
    { cloud: 'AWS', region: 'US West (Oregon)', edition: 'Enterprise', usdPerCredit: 3 },
    { cloud: 'AWS', region: 'US West (Oregon)', edition: 'Business Critical', usdPerCredit: 4 },
    { cloud: 'AWS', region: 'AP Sydney', edition: 'Standard', usdPerCredit: 2.75 },
    { cloud: 'AWS', region: 'AP Sydney', edition: 'Enterprise', usdPerCredit: 4.05 },
    { cloud: 'AWS', region: 'AP Sydney', edition: 'Business Critical', usdPerCredit: 5.5 },
  ],
  pricesSource: 'https://www.snowflake.com/en/pricing-options/calculator/',
  pricesRefreshedAt: null,
  connectors: [
    c('MySQL', 'CDC', 'mysql'),
    c('Oracle', 'CDC', 'oracle'),
    c('PostgreSQL', 'CDC', 'postgres'),
    c('SQL Server (CDC)', 'CDC', 'sql-server-cdc'),
    c('SQL Server (CT)', 'CDC', 'sql-server'),
    c('Google BigQuery', 'NON_CDC', 'google-big-query'),
    c('Kafka', 'NON_CDC', 'kafka'),
    c('Kinesis Data Streams', 'NON_CDC', 'kinesis'),
    c('MongoDB', 'NON_CDC', 'mongodb'),
    c('Amazon Ads', 'SAAS_API', 'amazon-ads'),
    c('Google Ads', 'SAAS_API', 'google-ads'),
    c('Google Sheets', 'SAAS_API', 'google-sheets'),
    c('HubSpot', 'SAAS_API', 'hubspot'),
    c('Jira Cloud', 'SAAS_API', 'jira-cloud'),
    c('LinkedIn Ads', 'SAAS_API', 'linkedin-ads'),
    c('Meta Ads', 'SAAS_API', 'meta-ads'),
    c('Microsoft Dataverse', 'SAAS_API', 'dataverse'),
    c('Salesforce Bulk API', 'SAAS_API', 'salesforce-bulk-api'),
    c('Shopify', 'SAAS_API', 'shopify'),
    c('Slack', 'SAAS_API', 'slack'),
    c('Veeva Vault', 'SAAS_API', 'veeva-vault'),
    c('Workday', 'SAAS_API', 'workday'),
    c('Box', 'FILES', 'box'),
    c('Google Drive', 'FILES', 'google-drive'),
    c('SharePoint', 'FILES', 'sharepoint'),
    ...(
      [
        ['Amazon S3', 'FILES', 'lists3'],
        ['Azure Data Lake Storage Gen2', 'FILES', 'listazuredatalakestorage'],
        ['Azure Blob Storage', 'FILES', 'listazureblobstorage_v12'],
        ['Google Cloud Storage', 'FILES', 'listgcsbucket'],
        ['SFTP', 'FILES', 'listsftp'],
        ['SMB file share', 'FILES', 'listsmb'],
        ['Generic JDBC database (Teradata, Db2, Sybase, ...)', 'NON_CDC', 'querydatabasetable'],
        ['Azure Event Hubs', 'NON_CDC', 'consumeazureeventhub'],
        ['Google Cloud Pub/Sub', 'NON_CDC', 'consumegcpubsub'],
        ['JMS / ActiveMQ', 'NON_CDC', 'consumejms'],
        ['Any REST API (InvokeHTTP)', 'SAAS_API', 'invokehttp'],
      ] as [string, ConnectorCategory, string][]
    ).map(([name, category, slug]) => ({
      name,
      category,
      status: 'CUSTOM_FLOW' as const,
      docUrl: `https://docs.snowflake.com/en/user-guide/data-integration/openflow/processors/${slug}`,
    })),
  ],
  connectorsRefreshedAt: null,
  fallback: true,
};

export function regionsFor(ref: ReferenceData, cloud: string): string[] {
  return Array.from(new Set(ref.prices.filter((p) => p.cloud === cloud).map((p) => p.region))).sort();
}

export function editionsFor(ref: ReferenceData, cloud: string, region: string): string[] {
  const eds = new Set(ref.prices.filter((p) => p.cloud === cloud && p.region === region).map((p) => p.edition));
  return EDITION_ORDER.filter((e) => eds.has(e)).concat(Array.from(eds).filter((e) => !EDITION_ORDER.includes(e)));
}

export function listPrice(ref: ReferenceData, cloud: string, region: string, edition: string): number | null {
  return ref.prices.find((p) => p.cloud === cloud && p.region === region && p.edition === edition)?.usdPerCredit ?? null;
}

export function fmtAsOf(iso: string | null): string {
  if (!iso) return 'built-in snapshot';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Sydney' });
}
