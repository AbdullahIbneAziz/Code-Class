# Supabase project settings (codeclass-dev)

These are dashboard settings that migrations cannot set. Re-check them after any project re-creation (ARCHITECTURE section 14.4).

## Auth (Authentication -> Sign In / Providers, Emails)
- Allow new users to sign up: OFF (public sign-up disabled)
- Confirm email: OFF
- Secure password change: OFF
- Custom SMTP: not configured (no email is ever sent)

## Storage buckets (created by migration 20261024000004_storage.sql)
| Bucket | Public | Max file size | Allowed MIME types | Extensions (enforced by policy) |
|---|---|---|---|---|
| lectures | no | 26214400 (25 MB) | any (null) | ipynb, py, pdf, pptx, png, jpg |
| questions | no | 26214400 (25 MB) | any (null) | ipynb, py, pdf, txt, zip |
| solutions | no | 26214400 (25 MB) | any (null) | ipynb, py, pdf, txt, zip |
| submissions | no | 5242880 (5 MB) | any (null) | ipynb, py |

- Since migration 20261202000002_octet_stream.sql all four buckets have `allowed_mime_types` = `{application/octet-stream}` (the table's "any (null)" is the original state). This is a bucket setting, so check it after a restore or re-creation; uploads with any other content type are refused.
- Policies exist for SELECT and INSERT only. There are no UPDATE or DELETE policies; deletion is done by the admin-client clean-up.
- The global storage upload limit (Project Settings -> Storage) must be at least 25 MB (free plan allows 50 MB).

## Phase 2 notes
- `replaced_files` has a `bucket` column: each row records which bucket (lectures, questions, solutions) holds the old file awaiting clean-up. Clean-up must delete from that bucket.
- A project restore or re-creation needs every migration in `supabase/migrations/`, up to `20261203000001_attach_age_guard.sql`, 23 in total, applied in order with `npm run db:push`:
  - Phase 1: 20261024000001-000007 (schema, access, rules, storage, storage_active_read, profile_checks, touch_last_seen_active).
  - Phase 2: 20261025000001-000006 (rule_helpers, files_lectures, assignments, assignment_lock_modes, finalize_submission, storage_live_rows).
  - Phase 3: 20261025000007 (marking_solutions), 20261026000001 (late_upload_lock).
  - Phase 4: 20261027000001-000002 (class_tests, test_instructions).
  - Phase 5A: 20261201000001-000002 (set_exception, visible_guards).
  - Phase 5B: 20261202000001 (housekeeping: `profiles.deactivated_at`, `finalize_submission` refuses before show-from, `set_exception` refuses a null excused flag), 20261202000002 (octet_stream: the four buckets only accept `application/octet-stream`), 20261202000003 (storage_listing: `list_storage_objects`, callable only by the service role, lists the four buckets' objects in one call for clean-up and Delete).
  - Phase 6: 20261203000001 (attach_age_guard: `check_file_object` and `finalize_submission` refuse an object whose newer stamp, max(`created_at`, `updated_at`), is more than 50 minutes old).

## Restore notes (ARCHITECTURE section 14.4)
- `npm run restore` resets `codeclass-test` and **replays all 23 migrations** onto it, then loads the data and uploads the files. The schema, storage policies and the four buckets therefore come from the migrations, not from the backup's data.
- The bucket `allowed_mime_types` (`{application/octet-stream}`) and size limits come from the migrations (20261024000004 and 20261202000002), so they are restored by the replay. Restored files are uploaded as `application/octet-stream`.
- The dashboard settings above (Auth: sign-up OFF, minimum password length 8, site URL, global storage limit) are **not** in a backup's data. Set them by hand on a new project; `codeclass-test` keeps its own.

## Auth values (config.toml mirrors these; the hosted dashboard must be set by hand)
- Minimum password length: **8** (Authentication -> Sign In / Providers -> Password). `supabase/config.toml` sets 8; the teacher changes the hosted dashboard setting.
- Session / JWT expiry: 3600 s (`jwt_expiry` in config.toml, the default).
- Site URL: `https://codeclass-tuition.netlify.app` (Authentication -> URL Configuration).
- Netlify site: `codeclass-tuition`, site id `86803e10-5330-4035-b6bf-71c6143d1064`.

## Migrations
Any new migration must be timestamped after `20261203000001` (that one is dated ahead of today), or it would be ordered before an already-applied migration.

## Environment variables
| Name | Notes |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public |
| `SUPABASE_SERVICE_ROLE_KEY` | secret, runtime only |
| `NEXT_PUBLIC_LOGIN_EMAIL_DOMAIN` | not secret; inlined at build time, so it must be set at **build time** (and runtime) on Netlify in all deploy contexts |
| `DATABASE_URL` | local tests and `db:push` only, never on Netlify |
