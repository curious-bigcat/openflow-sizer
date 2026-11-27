# Openflow Sizer

A sizing and pricing worksheet for Snowflake Openflow. It takes the customer sizing questionnaire
(see `openflow-sizing/Openflow Sizing - Sizing Information.csv`) and turns it into recommended
runtimes and warehouses, plus a monthly and annual cost estimate for the **one deployment model you
select** (BYOC is available only when the cloud is AWS):

- **Snowflake Deployment (SPCS):** runtime compute pools, billed per node-hour by instance family,
  plus the always-on `_CONTROL_POOL`.
- **BYOC:** Openflow credits per active runtime vCPU-hour, plus the customer's own EC2 node groups and
  data plane (EKS, NAT, storage).

Warehouse (CDC MERGE, batch loads, snapshot), Snowpipe Streaming ingest and telemetry costs are added
to both models.

The sizing itself runs in the browser. The worksheet is saved in the browser's localStorage and can be
exported as CSV or printed to PDF. The only Snowflake reads are the reference data below.

## Weekly reference data

`/api/reference` (owner's rights, cached 1 h) reads two tables in `TEMP.BSURESH`. Snowflake tasks owned by
`SALES_ENGINEER` refresh both every **Monday 04:00 Australia/Sydney** (`USING CRON 0 4 * * 1 Australia/Sydney`):

| Table | Refreshed by | Source |
| --- | --- | --- |
| `OPENFLOW_CREDIT_PRICES` (cloud, region, edition, USD per credit) | `REFRESH_CREDIT_PRICES()` via `OPENFLOW_REFRESH_CREDIT_PRICES_TASK` | Public Snowflake pricing calculator feed (`pricing_calculator.pricing.json`, "Credit On Demand", compute) |
| `OPENFLOW_CONNECTORS` (name, category, status, doc URL) | `REFRESH_OPENFLOW_CONNECTORS()` via `OPENFLOW_REFRESH_CONNECTORS_TASK` | **Packaged connectors:** the Openflow connectors docs list page plus each connector's page, classified with `AI_COMPLETE`; only GA and Public Preview are kept. **Custom-flow sources** (`STATUS = 'CUSTOM_FLOW'`): a curated source-to-processor map (e.g. Amazon S3 → `ListS3`, ADLS Gen2 → `ListAzureDataLakeStorage`, GCS → `ListGCSBucket`, SFTP, generic JDBC → `QueryDatabaseTable`, REST → `InvokeHTTP`), kept only while the processor page is listed in `/en/user-guide/data-integration/llms.txt` |

- Both procedures use the `HELP_SNOWFLAKE_DOCS_EXT_ACCESS` integration (docs.snowflake.com, www.snowflake.com).
- If a fetch fails or returns too few rows, the procedure keeps the previous data and returns `SKIPPED` or `FAILED`.
  Check runs with `TASK_HISTORY` on `TEMP.INFORMATION_SCHEMA`.
- `APP_PUBLISHER` has `USAGE` on the schema and `SELECT` on both tables. `/api/reference` caches results for 1 hour.

## UI, print and export

- **Theme:** Snowflake Inc. brand palette in `app/globals.css`: Snowflake Blue `#29B5E8` (SPCS), Mid-Blue `#11567F`,
  Midnight, Star Blue, Valencia Orange `#FF9F36` (BYOC), First Light and Purple Moon. The banner shows the official
  Snowflake wordmark (`public/snowflake-logo.svg`).
- **Tabs:** 01 Database CDC · 02 Database batch & streaming · 03 SaaS & APIs · 04 Files & object storage. Each source
  picker groups packaged connectors (GA / Preview badges) above custom-flow sources.
- **Assumptions:** an inline, collapsible panel above the results table (`components/sizer/assumptions.tsx`). Its
  groups are editable, only the selected model's rates are shown, and it counts edited values.
- **Print / PDF:** `components/sizer/print-report.tsx` is a print-only, A4, Snowflake-branded report with the cost
  summary, breakdown, runtimes, questionnaire answers, assumptions (edits flagged) and considerations.
- **CSV:** spreadsheet-ready report with a fixed 12-column grid, a title block, then UPPERCASE sections (Cost summary,
  Monthly cost breakdown, Recommended runtimes, Sizing notes, Questionnaire per workload, Assumptions). Cells hold plain
  numbers (no `$` or separators), units live in headers or a Unit column, tables have totals rows, and the file uses
  CRLF line endings and a UTF-8 BOM for Excel.
- **File names:** `Openflow_Estimate_<Customer>_<SPCS|BYOC>_<YYYY-MM-DD>.csv`.
- **Layout:** a guided 3-step flow (Customer & deployment, Workloads, Results) with a sticky step indicator that
  tracks your scroll position, vertical workload navigation showing on/off, source count and cost, a sticky cost
  summary on desktop, a bottom cost bar on mobile, and one Export menu (CSV, Print / PDF).
- If `/api/reference` fails, the app uses the snapshot in `lib/reference.ts` and shows a notice.
- The price per credit follows Cloud + Region + Edition (list price). Typing a value overrides it with a
  contracted rate, and "Reset to list price" undoes the override.

## Sizing considerations

`components/sizer/considerations.tsx` holds guidance from the Openflow cost and scaling docs, grouped as
runtimes and scaling, billing model, database CDC, ingest/files/AI, and platform and networking. Items that
apply to only one model are filtered by the selected deployment model.

## Questionnaire coverage

| Section | Inputs |
| --- | --- |
| 01 Database CDC | CDC connectors (multi-select), # DBs, avg DB size (TB), tables/DB, change events/day/DB, row size (KB), continuous vs scheduled, merge interval, shared warehouse, auto-suspend |
| 02 Database batch & streaming | database / streaming connectors plus custom-flow sources (generic JDBC, Event Hubs, Pub/Sub, JMS, …), # DBs, avg DB size, total tables, batch frequency, % changed between batches, shared runtimes, shared warehouse, auto-suspend |
| 03 SaaS & APIs | SaaS connectors plus custom-flow REST / webhook / Zendesk / Confluence, # endpoints, calls/endpoint/day, response size (KB), complexity (Simple / Medium / Complex / Advanced) |
| 04 Files & object storage | document connectors plus custom-flow S3, ADLS Gen2, Azure Blob, GCS, SFTP, FTP, SMB, Dropbox, Unity Catalog volumes, IMAP; files/month, avg file size (MB), complexity (Simple / Medium / Complex) |

## How the estimate works

All logic lives in `lib/openflow.ts`:

- `DEFAULT_ASSUMPTIONS` holds every rate (credit price, SPCS instance-family credits/hr, BYOC credits
  per vCPU-hr, EC2 $/hr, warehouse credits/hr, ingest and telemetry) and every sizing heuristic
  (GB/node/day, snapshot throughput, MERGE minutes, size thresholds). All of them can be edited in the
  **Assumptions** panel.
- `estimate()` sizes each workload and returns its runtime size, number of runtimes, min/max nodes,
  node-hours per day and warehouse. It prices each workload under both models, then totals SPCS,
  BYOC and the customer's preferred mix (each workload priced under its own preferred deployment).
- The packing rules: runtimes are bin-packed onto SPCS pool nodes or EC2 nodes, and always-on
  runtimes keep whole nodes up 24×7.

Runtime sizes follow the Openflow docs (Small = 1 vCPU, Medium = 4 vCPU, Large = 8 vCPU; BYOC on
m7i.xlarge / 4xlarge / 8xlarge). The default rates are indicative only. Check them against the
current Snowflake Service Consumption Table (Table 1(d) for SPCS, 1(g) for Openflow BYOC) and the
customer's cloud price list before sharing a number.

Not included: Cortex AI / ML functions used by Advanced API or Complex file processing, storage,
data transfer/egress, and support.

## Files

- `app/page.tsx` renders the `Sizer` component.
- `components/sizer/sizer.tsx` holds page state, localStorage, the questionnaire tabs and the export
  actions.
- `components/sizer/sections.tsx` has the four questionnaire sections.
- `components/sizer/results.tsx` has the verdict panel, the breakdown chart and the per-workload
  table.
- `components/sizer/assumptions.tsx` is the editable rates and heuristics sheet.
- `components/sizer/fields.tsx` has the form primitives.
- `lib/openflow.ts` is the sizing and pricing engine, plus formatting and CSV export.

## Run and deploy

- **Preview:** use the workspace **Preview** button. The preview container installs dependencies and
  runs `next dev`.
- **Deploy:** deploy from the workspace (app.yml v2: `APPS.PUBLIC.OPENFLOW_SIZER`, serverless). The
  build runs `next build`, which type-checks the code, so a type error fails the deploy.
- `compute_resource: SERVERLESS` can't be changed after the first deploy without dropping the app.

## Design brief

- **Who and when:** a Snowflake SE or account team member, on a call or preparing a proposal, filling
  in the customer's Openflow questionnaire.
- **The one question:** what will Openflow cost this customer per month on SPCS versus BYOC, and why?
- **Focal element:** a dark "ink" verdict panel with two large serif dollar figures (SPCS in cyan, BYOC
  in amber). It stays sticky beside the questionnaire on desktop and updates live as you type.
- **Direction:** an engineering worksheet on warm paper. Off-white background, deep navy ink panel,
  one hue per deployment model, an old-style serif for the numbers and a system sans for the form.
  Deliberately not a white dashboard with a row of stat cards.
- **Signature detail:** two faint flow lines (cyan and amber) and a dot grid across the verdict panel,
  echoing data moving through two paths. Steps are numbered 1–3 in a sticky indicator.
- **Next step:** tune assumptions, then export CSV or print the summary for the customer or deal
  desk.
- **Trust:** every rate and heuristic is visible and editable in Assumptions. Each workload row lists
  the notes behind its sizing, and the footer states what is and isn't included.
