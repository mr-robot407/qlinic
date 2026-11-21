#!/usr/bin/env bash
# Builds and deploys Qlinik to AWS.
#   Requires: Node 20+, Terraform 1.6+, AWS CLI v2 with credentials for the target account,
#   and infra/terraform.tfvars (copy from infra/terraform.tfvars.example).
set -euo pipefail
cd "$(dirname "$0")/.."

echo "→ Installing dependencies"
npm ci

echo "→ Testing and building the API"
npm test
npm run build --workspace services/api

echo "→ Applying infrastructure"
terraform -chdir=infra init -input=false
terraform -chdir=infra apply -input=false "$@"

echo "→ Building the web app with the deployed endpoints"
terraform -chdir=infra output -json web_env \
  | node -e 'const e=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(Object.entries(e).map(([k,v])=>`${k}=${v}`).join("\n"))' \
  > apps/web/.env.production.local
npm run build --workspace apps/web

BUCKET=$(terraform -chdir=infra output -raw web_bucket)
DIST=$(terraform -chdir=infra output -raw cloudfront_distribution_id)

echo "→ Uploading to s3://$BUCKET"
# Hashed assets can be cached for a year; the shell, service worker and manifest must always be fresh.
aws s3 sync apps/web/dist "s3://$BUCKET" --delete \
  --exclude index.html --exclude sw.js --exclude manifest.webmanifest \
  --cache-control "public, max-age=31536000, immutable"
for f in index.html sw.js manifest.webmanifest; do
  aws s3 cp "apps/web/dist/$f" "s3://$BUCKET/$f" --cache-control "no-cache"
done

echo "→ Refreshing CloudFront"
aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/index.html" "/sw.js" "/manifest.webmanifest" > /dev/null

echo
echo "Done. Web app: $(terraform -chdir=infra output -raw web_url)"
echo "Add that domain to Firebase → Authentication → Settings → Authorized domains if you haven't yet."
