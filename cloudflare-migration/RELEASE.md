# DarrylHarrisJr Cloudflare release candidate (not activated)

Built separately from the existing preview. This branch is not a live deployment; do not merge or open a pull request against main yet. No existing Netlify/Cloudflare project settings are changed.

- Build command: node cloudflare-migration/build-release.mjs
- Publish directory: dist-cloudflare-release (not the existing dist-cloudflare)
- Local test (Node 24): node cloudflare-migration/test-release.mjs
- Retains existing site HTML, chapter PDF and signed-book Stripe links. Validates sitemap, canonical URLs, form fields and merch redirects on every release build.
- Forms: chapter-1, contact, speaking. Main site and free-chapter page share chapter-1 form. Validated forms use the proposed new LEADS_DB schema, then notify the private LEAD_NOTIFIER Worker. A durable queue keeps pending submissions even when notifications fail. No test or historical submissions are copied to this database.
- The shared lead notifier code is included here; deploy only one private Worker (no public routes/workers.dev) for both author and DJGoLive sites.
- Production binding proposal: a new author lead database (lead-schema.sql), one private notifier service binding, approved sender and verified owner recipient, outbox retry schedule and backlog monitoring, abuse/rate controls. Never bind the existing two test-only databases. Outbox delivers at least once; a provider acknowledgement followed by a database failure can duplicate an email, but pending data remains durable.
- Gate: RELEASE_ENABLED=true and FORMS_RELEASE_ENABLED=true, canonical HTTPS domain only. Never set these before a separate staged rehearsal and approval. Until activation all requests are locked/noindex.
- Preserve MX/DKIM/SPF/DMARC, Google verification, www redirect, original robots/sitemap. Keep Netlify deployed and historical leads archived. A future custom-domain switch needs approval.

Pre-cutover: verify build in Cloudflare with release flags off; test separate isolated preview against fixed synthetic data, PDF HTTP range, checkout links (no charge), real-form storage and notification delivery to approved owner only, then verify mobile and desktop. Approve new production resource bindings, DNS, HTTPS and rollback separately. Monitor pending/review queue. 
