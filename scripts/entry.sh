set -eu
export DATABASE_URL="postgresql://chase:$(cat /run/chase/pg)@postgres:5432/chase"
export NEXTAUTH_SECRET="${NEXTAUTH_SECRET:-$(cat /run/chase/auth)}"
export VAULT_KEY="${VAULT_KEY:-$(cat /run/chase/vault)}"
export WA_VERIFY_TOKEN="${WA_VERIFY_TOKEN:-$(cat /run/chase/verify)}"
export S3_ACCESS_KEY="${S3_ACCESS_KEY:-chase-storage}"
export S3_SECRET_KEY="${S3_SECRET_KEY:-$(cat /run/chase/s3)}"
exec "$@"
