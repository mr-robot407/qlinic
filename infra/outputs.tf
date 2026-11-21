locals {
  api_url = local.has_domain ? "https://${local.api_host}" : aws_apigatewayv2_api.http.api_endpoint
  ws_url  = local.has_domain ? "wss://${local.ws_host}" : "${aws_apigatewayv2_api.ws.api_endpoint}/${aws_apigatewayv2_stage.ws.name}"
}

output "web_url" {
  value = "https://${local.web_host}"
}

output "api_url" {
  value = local.api_url
}

output "ws_url" {
  value = local.ws_url
}

# Paste these into the registrar (GoDaddy → DNS → Nameservers → "I'll use my own nameservers").
output "name_servers" {
  value = local.has_domain ? aws_route53_zone.main[0].name_servers : []
}

output "table_name" {
  value = aws_dynamodb_table.main.name
}

output "user_pool_id" {
  value = aws_cognito_user_pool.staff.id
}

output "user_pool_client_id" {
  value = aws_cognito_user_pool_client.console.id
}

output "web_bucket" {
  value = aws_s3_bucket.web.bucket
}

output "cloudfront_distribution_id" {
  value = aws_cloudfront_distribution.web.id
}

# Everything the web build needs, written to apps/web/.env.production.local by scripts/deploy.sh
output "web_env" {
  value = {
    VITE_API_URL               = local.api_url
    VITE_WS_URL                = local.ws_url
    VITE_AUTH_MODE             = "prod"
    VITE_COGNITO_REGION        = var.region
    VITE_COGNITO_CLIENT_ID     = aws_cognito_user_pool_client.console.id
    VITE_FIREBASE_API_KEY      = var.firebase_api_key
    VITE_FIREBASE_AUTH_DOMAIN  = var.firebase_auth_domain
    VITE_FIREBASE_PROJECT_ID   = var.firebase_project_id
    VITE_FIREBASE_APP_ID       = var.firebase_app_id
  }
}
