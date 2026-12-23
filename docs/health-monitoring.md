# Production health monitoring

OrbitLens production is monitored by a scheduled GitHub Actions workflow that calls the production health endpoint and verifies a real PostgreSQL query completed.

## Health endpoint

Endpoint: `https://orbitlens-gamma.vercel.app/api/v1/health`

`app/api/v1/[...path]/route.ts` handles the endpoint. When `DATABASE_URL` is configured, the endpoint opens a short-lived PostgreSQL client, runs the read-only query `SELECT 1 FROM orbit.sources LIMIT 1`, and closes the client. The query has no writes, no database mutations and no dependency on a specific row.

- Healthy database: HTTP `200`, body `{"status":"ok","mode":"postgres","database":"connected"}`.
- Unavailable database, connection failure or timeout (4.5 seconds): HTTP `503`, body `{"status":"error","mode":"postgres","database":"unavailable"}`. Error details, credentials and connection strings are never returned.
- Archive-only local mode (`DATABASE_URL` unset): HTTP `200`, body `{"mode":"archive","database":"not-configured"}`. This preserves the historical no-database workspace, but the monitoring workflow rejects it because PostgreSQL connectivity is not verified.
- Responses use `Cache-Control: no-store, no-cache, must-revalidate, max-age=0` plus CDN no-store headers, and the route is forced dynamic so Next.js does not cache it.

## Scheduled workflow

Workflow: `.github/workflows/production-health.yml`

- Schedule: `0 */8 * * *` (every eight hours at 00:00, 08:00 and 16:00 UTC).
- Manual run: Actions -> **Production health** -> **Run workflow** (`workflow_dispatch`). The optional `health_url` input defaults to the production endpoint and exists only to exercise the failure path against a controlled endpoint; normal manual and scheduled runs call production.
- Runner script: `scripts/check-health.mjs`, using only Node.js built-ins and no secrets.
- Validation: requires HTTP `200`, JSON fields `status=ok`, `mode=postgres`, `database=connected`, and a `Cache-Control` header containing `no-store`.
- Retries: up to 3 attempts, 10 second timeout per request and bounded backoff (5 seconds, then 10 seconds) for transient failures. After the final attempt the step emits a GitHub error annotation and exits non-zero, failing the job.
- Permissions: workflow token has `contents: read` only. No repository secrets or paid services are used.

## Failure notifications

The workflow itself does not send email or messages. GitHub Actions displays failed runs in the repository Actions tab and exposes the `::error` annotation on the failed run.

The repository owner can enable GitHub's built-in failure notifications without extra services:

1. Open GitHub personal settings -> **Notifications**.
2. Under **System**, enable **Actions** for email and/or web notifications.
3. Enable the option to only notify for failed workflows if you do not want success emails.
4. Open the repository and choose **Watch -> Custom** (or **All Activity**) so failed workflow notifications are delivered.
5. Optionally enable GitHub Mobile notifications for failed workflow runs.

Scheduled workflow failures are attributed to the user who last changed the cron schedule or triggered the workflow, so the owner should keep the scheduling account and notification recipient the same. Verify after enabling by running the failure-detection procedure below or re-running a failed job; a failed run must show a red conclusion and the error annotation.

## Supabase free-tier inactivity policy and limitations

Supabase's production checklist states that Free Plan projects exhibiting low activity over a 7-day period may be paused, that paused projects can be restored from the Supabase dashboard, and that upgrading to Pro is what guarantees no inactivity pause. Source: https://supabase.com/docs/guides/platform/going-into-prod (Availability section).

This monitoring performs one read-only query every eight hours (three per day, 21 per week), which is minimal activity and adds no database-record mutations. It is intended to detect outages and inactivity-related unavailability quickly. It does **not** guarantee that Supabase will never pause the project: Supabase does not publish an activity threshold that this job can guarantee to satisfy. Any pause will be detected as HTTP 503 on the next scheduled run, and the workflow will fail. No paid plan or artificial payment activity is introduced.

### Recovery if the Supabase project is paused

1. Open the Supabase dashboard for the project (`https://supabase.com/dashboard/project/_`).
2. Select the paused project and use the restore/unpause action shown on the project page, then wait for the project to finish restoring.
3. Confirm `https://orbitlens-gamma.vercel.app/api/v1/health` returns HTTP 200 with `database: "connected"`.
4. Manually run the **Production health** workflow from the GitHub Actions tab to confirm recovery and that the scheduled check path passes.

## Failure detection testing

Run the checker against controlled local responses (`HEALTH_URL=http://127.0.0.1:<port>`):

- Healthy mock returning HTTP 200 with `{status:"ok",mode:"postgres",database:"connected"}` and `Cache-Control: no-store`: exits 0.
- Healthy JSON but missing database confirmation (for example archive mode): exits 1.
- HTTP 503 database unavailable: exhausts bounded retries and exits 1.
- Transient 503 followed by healthy 200: succeeds on retry.
- Non-JSON or timed-out response: exhausts bounded retries and exits 1.

The endpoint itself can be tested locally with a built Next.js server and `DATABASE_URL` pointed at a reachable or unreachable database. Credentials and connection strings are never printed by the script or returned by the endpoint.
