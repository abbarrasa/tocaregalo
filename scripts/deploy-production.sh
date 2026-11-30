#!/usr/bin/env bash

# Despliega TocaRegalo a Cloudflare Workers desde la rama main.
# Hace controles, muestra migraciones/secretos y solicita confirmación antes
# de modificar D1 y antes de publicar. Nunca contiene valores de secretos.

set -Eeuo pipefail

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly PROJECT_DIR="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
readonly CONFIG="${PROJECT_DIR}/wrangler.production.jsonc"
readonly DATABASE="tocaregalo-prod"
readonly APP_ORIGIN="https://tocaregalo.es"
readonly WWW_ORIGIN="https://www.tocaregalo.es"
readonly BACKUP_DIR="${TOCAREGALO_BACKUP_DIR:-${HOME}/backups/tocaregalo}"

cd "${PROJECT_DIR}"

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

section() {
  printf '\n\n== %s ==\n' "$*"
}

confirm() {
  local prompt="$1"
  local expected="${2:-s}"
  local answer

  [[ -t 0 ]] || fail "Se necesita una terminal interactiva para confirmar: ${prompt}"
  printf '%s [%s]: ' "$prompt" "$expected"
  IFS= read -r answer
  [[ "${answer,,}" == "${expected,,}" ]]
}

command -v git >/dev/null || fail 'No encuentro git.'
command -v node >/dev/null || fail 'No encuentro Node.js.'
command -v npm >/dev/null || fail 'No encuentro npm.'
command -v curl >/dev/null || fail 'No encuentro curl.'
[[ -f "${CONFIG}" ]] || fail "No existe ${CONFIG}."

section '1. Comprobar rama, cambios locales y sincronización con GitHub'
branch="$(git branch --show-current)"
[[ "${branch}" == main ]] || fail "Estás en '${branch}', no en main. Cambia a main y vuelve a ejecutar el script."
[[ -z "$(git status --porcelain)" ]] || fail 'El árbol de trabajo tiene cambios. Revísalos, guárdalos en main y vuelve a ejecutar el script.'

git fetch --quiet origin main || fail 'No se pudo actualizar la referencia origin/main.'
local_commit="$(git rev-parse HEAD)"
remote_commit="$(git rev-parse origin/main)"
[[ "${local_commit}" == "${remote_commit}" ]] || fail 'Tu main no coincide con origin/main. Ejecuta git pull --ff-only origin main y vuelve a iniciar el despliegue.'
printf 'Commit que se desplegará: '
git log -1 --oneline

section '2. Comprobar Node y autenticación de Cloudflare'
node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
(( node_major >= 24 )) || fail "Se requiere Node 24 o posterior; tienes $(node -v)."
node --version
npm --version

# Instala exactamente las dependencias recogidas en package-lock.json.
npm ci

# Muestra la cuenta activa de Wrangler y detiene el proceso si no hay sesión.
npx wrangler whoami

section '3. Ejecutar controles de calidad y compilar el frontend'
npm test
npm run typecheck
npm run build:frontend

section '4. Revisar la configuración de destino'
printf 'Configuración: %s\n' "${CONFIG}"
printf 'Base de datos remota: %s\n' "${DATABASE}"
printf 'Aplicación: %s\n' "${APP_ORIGIN}"
printf 'Remitente: no-reply@tocaregalo.es\n'
printf 'Comprueba que APP_ENV=production, RESEND_TEST_MODE=false, APP_ORIGIN y el binding DB sean correctos.\n'
confirm '¿Has revisado la configuración de producción?' s || fail 'Despliegue cancelado.'

section '5. Revisar nombres de secretos de producción'
npx wrangler secret list --config "${CONFIG}"
cat <<'EOF'
Comprueba que Cloudflare ya tiene los secretos necesarios para esta aplicación:
  DRAW_KEY_ID
  DRAW_CIPHER_KEY_HEX
  DRAW_INDEX_KEY_HEX
  RESEND_API_KEY
  GOOGLE_CLIENT_SECRET (si se usa el acceso con Google)

Si falta alguno, cancela el script y créalo con:
  npx wrangler secret put NOMBRE_DEL_SECRETO --config wrangler.production.jsonc

No reemplaces las claves DRAW_* por otras durante un despliegue normal: las
asignaciones guardadas podrían dejar de poder descifrarse.
EOF
confirm '¿Has confirmado que los secretos requeridos existen y son los correctos?' s || fail 'Despliegue cancelado.'

section '6. Revisar las migraciones pendientes en D1'
migration_output="$(npx wrangler d1 migrations list "${DATABASE}" --remote --config "${CONFIG}")"
printf '%s\n' "${migration_output}"
printf '\nSi hay migraciones pendientes, comprueba que pertenecen a esta versión y son compatibles con el Worker actualmente desplegado.\n'
if confirm '¿La salida anterior muestra migraciones pendientes que quieres aplicar?' s; then
  # La exportación puede contener datos personales. Queda fuera del repositorio
  # y con permisos restrictivos; consérvala de forma segura.
  install -d -m 700 "${BACKUP_DIR}"
  backup_file="${BACKUP_DIR}/tocaregalo-prod-before-migrations-$(date +%Y%m%d-%H%M%S).sql"
  umask 077
  npx wrangler d1 export "${DATABASE}" \
    --remote \
    --output "${backup_file}" \
    --config "${CONFIG}"
  chmod 600 "${backup_file}"
  printf 'Exportación de respaldo guardada en: %s\n' "${backup_file}"
  confirm '¿Has revisado la lista de migraciones y quieres aplicarlas ahora?' s || fail 'Despliegue cancelado antes de modificar D1.'
  npx wrangler d1 migrations apply "${DATABASE}" --remote --config "${CONFIG}"
else
  printf 'Se omite la aplicación de migraciones.\n'
fi

section '7. Validar el paquete sin publicarlo'
npx wrangler deploy \
  --dry-run \
  --config "${CONFIG}" \
  --outdir dist/worker-production

section '8. Confirmación final y publicación en producción'
printf 'Se publicará el Worker tocaregalo con el Cron configurado en %s.\n' "${APP_ORIGIN}"
confirm 'Escribe DESPLEGAR para continuar' DESPLEGAR || fail 'Despliegue cancelado antes de publicar.'
npx wrangler deploy --config "${CONFIG}"

section '9. Comprobar respuestas públicas'
health_body="$(curl --silent --show-error --fail "${APP_ORIGIN}/health")" || fail 'El Worker se publicó, pero /health no respondió correctamente.'
printf 'GET %s/health → %s\n' "${APP_ORIGIN}" "${health_body}"
[[ "${health_body}" =~ \"status\"[[:space:]]*:[[:space:]]*\"ok\" ]] || fail 'El Worker se publicó, pero /health no devolvió status=ok.'

root_status="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' "${APP_ORIGIN}/")"
printf 'GET %s/ → HTTP %s\n' "${APP_ORIGIN}" "${root_status}"
[[ "${root_status}" == 200 ]] || fail 'El Worker se publicó, pero la portada no devuelve HTTP 200.'

www_result="$(curl --silent --show-error --output /dev/null --write-out '%{http_code} %{redirect_url}' "${WWW_ORIGIN}/")"
www_status="${www_result%% *}"
www_target="${www_result#* }"
printf 'GET %s/ → HTTP %s; destino: %s\n' "${WWW_ORIGIN}" "${www_status}" "${www_target}"
case "${www_status}" in
  301|302|307|308)
    [[ "${www_target}" == "${APP_ORIGIN}/"* ]] || fail 'www responde con redirección, pero no dirige al dominio canónico tocaregalo.es.'
    ;;
  *) fail 'www no está redirigiendo al dominio canónico. Comprueba la regla de redirección en Cloudflare.' ;;
esac

cat <<'EOF'

Despliegue completado. Haz además una comprobación manual en el navegador:
  - iniciar sesión y navegar por la aplicación;
  - probar OAuth de Google si está habilitado;
  - comprobar el envío de un correo de prueba a un buzón autorizado;
  - revisar Cloudflare > Worker > Logs/Invocations para confirmar actividad del Cron.

/health solo comprueba que el Worker responde; no verifica por sí solo D1,
secretos, entrega de correo ni procesamiento programado.
EOF
