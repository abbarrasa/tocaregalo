#!/usr/bin/env bash

# Deploy TocaRegalo to the Cloudflare production Worker.
#
# Local use (interactive):
#   npm run deploy:production
#
# GitHub Actions use (release tag):
#   scripts/deploy-production.sh --mode preflight --tag TAG --commit SHA \
#     --migration-plan-file PATH
#   scripts/deploy-production.sh --mode deploy --tag TAG --commit SHA \
#     --migration-plan-file PATH
#
# CI deploys the immutable commit referenced by the release tag. The GitHub
# production environment must require approval before the deploy job starts.

set -Eeuo pipefail

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly PROJECT_DIR="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
readonly CONFIG="${PROJECT_DIR}/wrangler.production.jsonc"
readonly DATABASE="tocaregalo-prod"
readonly APP_ORIGIN="https://tocaregalo.es"
readonly WWW_ORIGIN="https://www.tocaregalo.es"
readonly BACKUP_DIR="${TOCAREGALO_BACKUP_DIR:-${HOME}/backups/tocaregalo}"

MODE="interactive"
RELEASE_TAG=""
RELEASE_COMMIT=""
MIGRATION_PLAN_FILE=""
PLAINTEXT_BACKUP_TO_CLEAN=""

usage() {
  cat <<'EOF'
Usage:
  scripts/deploy-production.sh
  scripts/deploy-production.sh --mode preflight --tag TAG --commit SHA --migration-plan-file PATH
  scripts/deploy-production.sh --mode deploy --tag TAG --commit SHA --migration-plan-file PATH

The no-argument mode is interactive and deploys the current, synchronized main
branch. CI modes require a release tag and its exact commit SHA.
EOF
}

while (($#)); do
  case "$1" in
    --mode) MODE="${2:?Missing value for --mode}"; shift 2 ;;
    --tag) RELEASE_TAG="${2:?Missing value for --tag}"; shift 2 ;;
    --commit) RELEASE_COMMIT="${2:?Missing value for --commit}"; shift 2 ;;
    --migration-plan-file) MIGRATION_PLAN_FILE="${2:?Missing value for --migration-plan-file}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'ERROR: Unknown argument: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

cleanup_plaintext_backup() {
  if [[ -n "${PLAINTEXT_BACKUP_TO_CLEAN}" ]]; then
    rm -f -- "${PLAINTEXT_BACKUP_TO_CLEAN}"
    PLAINTEXT_BACKUP_TO_CLEAN=""
  fi
}

section() {
  printf '\n\n== %s ==\n' "$*"
}

confirm() {
  local prompt="$1"
  local expected="${2:-s}"
  local answer

  [[ -t 0 ]] || fail "A terminal is required for confirmation: ${prompt}"
  printf '%s [%s]: ' "$prompt" "$expected"
  IFS= read -r answer
  [[ "${answer,,}" == "${expected,,}" ]]
}

require_commands() {
  local command_name
  for command_name in git node npm curl; do
    command -v "$command_name" >/dev/null || fail "Required command not found: ${command_name}"
  done
  [[ -f "${CONFIG}" ]] || fail "Missing production config: ${CONFIG}"
}

verify_release_checkout() {
  [[ "${RELEASE_TAG}" ]] || fail '--tag is required for CI modes.'
  [[ "${RELEASE_COMMIT}" =~ ^[0-9a-fA-F]{40}$ ]] || fail '--commit must be a full 40-character Git SHA.'
  [[ "${MIGRATION_PLAN_FILE}" ]] || fail '--migration-plan-file is required for CI modes.'
  git check-ref-format "refs/tags/${RELEASE_TAG}" >/dev/null || fail "Invalid release tag: ${RELEASE_TAG}"

  section 'Verify release tag and main ancestry'
  git fetch --quiet origin main --tags || fail 'Could not fetch origin/main and release tags.'
  local tag_commit
  tag_commit="$(git rev-parse --verify "refs/tags/${RELEASE_TAG}^{commit}")" || fail "Tag does not resolve to a commit: ${RELEASE_TAG}"
  [[ "${tag_commit}" == "${RELEASE_COMMIT}" ]] || fail 'The release tag does not point to GITHUB_SHA.'
  [[ "$(git rev-parse HEAD)" == "${RELEASE_COMMIT}" ]] || fail 'The checked-out commit is not the release commit.'
  git merge-base --is-ancestor "${RELEASE_COMMIT}" origin/main || fail 'The release commit is not contained in origin/main.'
  [[ -z "$(git status --porcelain)" ]] || fail 'The checkout has uncommitted changes.'
  printf 'Release tag: %s\nCommit: %s\n' "${RELEASE_TAG}" "${RELEASE_COMMIT}"
}

verify_local_main() {
  section 'Check branch and synchronization with GitHub'
  local branch local_commit remote_commit
  branch="$(git branch --show-current)"
  [[ "${branch}" == main ]] || fail "Current branch is '${branch}', not main."
  [[ -z "$(git status --porcelain)" ]] || fail 'The working tree has changes.'
  git fetch --quiet origin main || fail 'Could not update origin/main.'
  local_commit="$(git rev-parse HEAD)"
  remote_commit="$(git rev-parse origin/main)"
  [[ "${local_commit}" == "${remote_commit}" ]] || fail 'Local main does not match origin/main.'
  printf 'Commit to deploy: '
  git log -1 --oneline
}

install_dependencies() {
  section 'Install locked dependencies'
  local node_major
  node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
  (( node_major >= 24 )) || fail "Node 24 or later is required; found $(node -v)."
  node --version
  npm --version
  npm ci
}

verify_cloudflare_auth() {
  section 'Check Cloudflare authentication'
  npx wrangler whoami
}

run_quality_checks() {
  section 'Run quality checks and build frontend'
  npm test
  npm run typecheck
  npm run build:frontend
}

review_secrets() {
  section 'List production Worker secret names'
  npx wrangler secret list --config "${CONFIG}"
  cat <<'EOF'
Confirm these secrets exist in production (values are never displayed):
  DRAW_KEY_ID
  DRAW_CIPHER_KEY_HEX
  DRAW_INDEX_KEY_HEX
  RESEND_API_KEY
  GOOGLE_CLIENT_SECRET (if Google sign-in is enabled)

Do not rotate DRAW_* keys during a normal deployment; stored assignments may
become unreadable. The Actions deployment token needs only the Cloudflare
permissions required for Worker deployment, D1 export/migrations, and secret
listing. Use a separate read-only token for preflight where practical.
EOF
}

read_migration_plan() {
  local output
  output="$(npx wrangler d1 migrations list "${DATABASE}" --remote --config "${CONFIG}")" || \
    fail 'Could not read the remote D1 migration state.'
  printf '%s\n' "${output}"
  if [[ "${MODE}" == preflight ]]; then
    install -d -m 700 "$(dirname -- "${MIGRATION_PLAN_FILE}")"
    printf '%s\n' "${output}" >"${MIGRATION_PLAN_FILE}"
    printf 'Migration plan saved to %s\n' "${MIGRATION_PLAN_FILE}"
  elif [[ "${MODE}" == deploy ]]; then
    [[ -f "${MIGRATION_PLAN_FILE}" ]] || fail 'The approved migration plan artifact is missing.'
    if ! cmp -s <(printf '%s\n' "${output}") "${MIGRATION_PLAN_FILE}"; then
      fail 'Remote migration state changed after preflight. Stop and review a fresh preflight before continuing.'
    fi
  fi
  MIGRATION_OUTPUT="${output}"
}

dry_run() {
  section 'Dry run: validate production Worker package'
  npx wrangler deploy --dry-run --config "${CONFIG}" --outdir dist/worker-production
}

create_backup() {
  section 'Back up production D1 before migrations'
  if [[ "${MODE}" == deploy ]]; then
    [[ -n "${D1_BACKUP_ENCRYPTION_KEY:-}" ]] || fail 'D1_BACKUP_ENCRYPTION_KEY is required for CI deployments.'
  fi
  local backup_file
  if [[ -n "${TOCAREGALO_BACKUP_FILE:-}" ]]; then
    backup_file="${TOCAREGALO_BACKUP_FILE}"
    install -d -m 700 "$(dirname -- "${backup_file}")"
  else
    install -d -m 700 "${BACKUP_DIR}"
    backup_file="${BACKUP_DIR}/tocaregalo-prod-before-migrations-$(date +%Y%m%d-%H%M%S).sql"
  fi
  if [[ "${MODE}" == deploy ]]; then
    PLAINTEXT_BACKUP_TO_CLEAN="${backup_file}"
    trap cleanup_plaintext_backup EXIT
  fi
  umask 077
  npx wrangler d1 export "${DATABASE}" --remote --output "${backup_file}" --config "${CONFIG}"
  chmod 600 "${backup_file}"

  if [[ "${MODE}" == deploy ]]; then
    local encrypted_file="${backup_file}.enc"
    node "${SCRIPT_DIR}/encrypt-d1-export.mjs" "${backup_file}" "${encrypted_file}"
    rm -f -- "${backup_file}"
    PLAINTEXT_BACKUP_TO_CLEAN=""
    trap - EXIT
    backup_file="${encrypted_file}"
    if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
      printf 'backup_path=%s\n' "${backup_file}" >>"${GITHUB_OUTPUT}"
    fi
  fi
  printf 'D1 backup ready: %s\n' "${backup_file}"
}

apply_migrations() {
  section 'Apply pending D1 migrations'
  if ! npx wrangler d1 migrations apply "${DATABASE}" --remote --config "${CONFIG}"; then
    cat >&2 <<'EOF'
ERROR: Wrangler returned an error while applying D1 migrations. Some migrations
may already have been applied. Do not retry blindly: inspect the remote
migration list and Cloudflare operation status, then run a fresh preflight and
review the remaining migrations before another deployment attempt.
EOF
    exit 1
  fi
}

publish_worker() {
  section 'Publish production Worker'
  npx wrangler deploy --config "${CONFIG}"
}

check_public_endpoints() {
  section 'Check public endpoints'
  local health_body root_status www_result www_status www_target
  health_body="$(curl --silent --show-error --fail "${APP_ORIGIN}/health")" || fail 'Worker published, but /health failed.'
  printf 'GET %s/health -> %s\n' "${APP_ORIGIN}" "${health_body}"
  [[ "${health_body}" =~ \"status\"[[:space:]]*:[[:space:]]*\"ok\" ]] || fail '/health did not return status=ok.'

  root_status="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' "${APP_ORIGIN}/")"
  printf 'GET %s/ -> HTTP %s\n' "${APP_ORIGIN}" "${root_status}"
  [[ "${root_status}" == 200 ]] || fail 'The home page did not return HTTP 200.'

  www_result="$(curl --silent --show-error --output /dev/null --write-out '%{http_code} %{redirect_url}' "${WWW_ORIGIN}/")"
  www_status="${www_result%% *}"
  www_target="${www_result#* }"
  printf 'GET %s/ -> HTTP %s; target: %s\n' "${WWW_ORIGIN}" "${www_status}" "${www_target}"
  case "${www_status}" in
    301|302|307|308)
      [[ "${www_target}" == "${APP_ORIGIN}/"* ]] || fail 'www did not redirect to canonical tocaregalo.es.'
      ;;
    *) fail 'www is not redirecting to the canonical domain.' ;;
  esac
}

run_preflight() {
  section 'Preflight release deployment'
  verify_release_checkout
  install_dependencies
  verify_cloudflare_auth
  run_quality_checks
  review_secrets
  read_migration_plan
  dry_run
  printf '\nPreflight completed. Review the migration list and dry-run output before approving environment production.\n'
}

run_ci_deploy() {
  [[ -n "${D1_BACKUP_ENCRYPTION_KEY:-}" ]] || fail 'D1_BACKUP_ENCRYPTION_KEY is required for CI deployments.'
  section 'Deploy approved release'
  verify_release_checkout
  install_dependencies
  verify_cloudflare_auth

  section 'Build and validate production Worker before touching D1'
  npm run build:frontend
  dry_run

  review_secrets
  read_migration_plan
  create_backup
  apply_migrations
  publish_worker
  check_public_endpoints
  printf '\nProduction deployment completed for %s (%s).\n' "${RELEASE_TAG}" "${RELEASE_COMMIT}"
}

run_interactive() {
  verify_local_main
  install_dependencies
  verify_cloudflare_auth
  run_quality_checks

  section 'Review production configuration'
  printf 'Configuration: %s\nDatabase: %s\nApplication: %s\n' "${CONFIG}" "${DATABASE}" "${APP_ORIGIN}"
  confirm 'Have you reviewed the production configuration?' s || fail 'Deployment cancelled.'
  review_secrets
  confirm 'Have you confirmed the required production secrets exist?' s || fail 'Deployment cancelled.'

  section 'Review pending D1 migrations'
  read_migration_plan
  confirm 'Do you want to apply the migrations shown above?' s || fail 'Deployment cancelled before modifying D1.'
  create_backup
  apply_migrations
  dry_run
  confirm 'Type DEPLOY to publish to production' DEPLOY || fail 'Deployment cancelled before publishing.'
  publish_worker
  check_public_endpoints
}

require_commands
cd "${PROJECT_DIR}"

case "${MODE}" in
  preflight) run_preflight ;;
  deploy) run_ci_deploy ;;
  interactive) run_interactive ;;
  *) fail "Unknown mode '${MODE}'. Use preflight, deploy, or no arguments for interactive mode." ;;
esac
