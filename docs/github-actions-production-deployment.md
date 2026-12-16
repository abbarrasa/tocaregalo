# TocaRegalo GitHub release deployment review

## Changes in this bundle

- `.github/workflows/deploy-production.yml` runs preflight on a published
  stable release (drafts and prereleases do not deploy), then waits for the
  `production` environment before making changes.
- `scripts/deploy-production.sh` keeps the interactive local path and adds
  `preflight` and `deploy` modes for the exact release tag and commit.
- `scripts/encrypt-d1-export.mjs` and `scripts/decrypt-d1-export.mjs` protect
  D1 exports uploaded as short-lived workflow artifacts.

## GitHub setup required before the first release

1. Add repository secret `CLOUDFLARE_ACCOUNT_ID`.
2. Add repository secret `CLOUDFLARE_PREFLIGHT_API_TOKEN` with read access
   sufficient for `wrangler whoami`, remote D1 migration listing, and listing
   Worker secret names. It is used before the approval gate.
3. Configure the GitHub environment named `production` with required reviewers.
   Add environment secrets `CLOUDFLARE_API_TOKEN` (Worker deploy, D1 export and
   migration permissions) and `D1_BACKUP_ENCRYPTION_KEY`.
4. Generate the backup key with `openssl rand -base64 32` and save the exact
   output as the environment secret. Keep a separate secure copy: losing it
   makes the encrypted D1 export artifacts unreadable.
5. Allow the release tag pattern in the `production` environment's deployment
   branch/tag rules. The workflow verifies that the tagged commit is an
   ancestor of `main`.
6. Merge the workflow into the repository's default branch before publishing a
   release; GitHub requires the workflow file on the default branch for release
   events.

The migration list and dry-run output are available in the preflight job before
the deployment job requests approval. The deployment job compares the current
remote migration output to the reviewed plan and stops if it changed. It makes
an encrypted D1 export before calling `wrangler d1 migrations apply`. Migration
errors are not retried automatically because the remote database may have
accepted some statements even if the client lost its connection.

The D1 backup artifact is retained for seven days. Download it from the Actions
run, then decrypt it on a trusted machine with:

```sh
export D1_BACKUP_ENCRYPTION_KEY='the-base64-key-stored-in-GitHub'
node scripts/decrypt-d1-export.mjs encrypted-d1-backup.enc tocaregalo-prod.sql
```

The decrypted SQL contains production data. Protect it and remove it when it is
no longer needed. A Worker rollback does not roll back D1.
