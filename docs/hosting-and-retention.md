# Hosting and retention

## Deployment assumptions

Deploy the Next.js site, the Express API and the extraction worker from versioned artifacts. The site reads the public API and forwards same-origin CMS requests. The worker needs Postgres and the private object store, with no incoming public port. Run it near both services. Keep storage and database credentials in deployment configuration and restrict private object access to the API and worker identities that need it.

The public site and distribution consumers can deploy independently of the CMS and worker. To put the reader and editorial entry points on separate origins, route only public pages and public API operations at the reader origin, and route the CMS, session and staff API operations at the editorial origin. Use the same authoritative Postgres and private storage. Each origin has its own host-bound session cookies. Use the same canonical public site origin in both runtimes. Deploy additive database migrations before code that uses them. Public delivery does not require a running distribution consumer or the availability of OCR.

Plan for Postgres with backups and sufficient connections for API replicas and workers. Use private, versioned object storage for PDFs, previews and media. Enable TLS, set the public origin, configure trusted proxies and CORS to the actual deployment, and use a host that permits a commercial news site and its expected file traffic. Review commercial terms and quotas before purchase.

## Monthly cost drivers

| Area | Measure |
| --- | --- |
| Object storage | Bytes for incoming PDFs and Quark projects, original files, derivatives, media versions and backups. Include storage requests. |
| Reader bandwidth | PDF downloads, article images, page previews and RSS or feed requests. Track egress and cache behavior separately. |
| PDF processing | New and replacement issues per month, page dimensions, render time, duplicate renders, retry rate and generated file sizes. |
| OCR | Scanned and mixed pages, CPU and memory per page, worker runtime, language data and retries. Use measured values from representative issues. |
| Document processing | Page extraction, manifests, proof desk and import assembly, including intermediate storage and CPU. |
| Model usage | No model provider is required for the current publication or feed path. If a provider is separately approved later, budget for its measured calls, inputs, outputs, retries and any retained data. |
| Database | Compute hours, connections, storage and index growth, backup retention and restore requirements. Include the append-only change journal. |
| Application hosting | API and Next.js compute, request volume, logs and monitoring. Include increased polling and download traffic during release. |

## Retention settings

| Data | Current behavior and setting |
| --- | --- |
| Extraction cache | In **System Jobs → सेटिंग**, set the cache age from 1 to 365 days and the number of files per cleanup. The default age is 30 days. Request cleanup from the system status tab as needed. |
| Reader aggregates | In **System Jobs → सेटिंग**, set the retention period from 1 to 365 days. The default is 365 days. The API worker applies it during daily cleanup. The same tab can turn off new public collection. |
| Story bin | An unreleased story is eligible for permitted manual removal after 30 days. Published stories have a separate withdrawal process. |
| Sessions and retries | Sessions expire after seven days. Staff sessions also expire after twelve hours idle, reader sessions after three days idle. Downloading a whole paper needs an account and is limited to one a minute and twenty a day. Identical command retries use the saved idempotency entry for 24 hours. |
| Feed records | Change entries have no automatic expiry. Keep them for the replay contract. Feed token credentials stop working when revoked, while metadata and audit history remain. |
| Private submissions and registrations | Use the inbox and event workflows to redact records when authorized. Directory public consent can expire or be revoked. The owners must approve deletion periods for contact information and minors' records before production. There is no automatic age-based deletion for these records. |
| Uploads, media, backups and logs | Retain approved originals and derivatives needed to reproduce public issues. Choose storage version and backup expiry explicitly. Review unreferenced media in operations before removing it. Limit production log access and retention. |

See [local setup](run-local.md) and [recovery procedures](operations-recovery.md).

Set the same random `WEB_SERVER_KEY` (32 or more characters) on the API and the web server. Page rendering reaches the API from one address; the key exempts it from public read limits. Do not prefix it with `NEXT_PUBLIC_`.
