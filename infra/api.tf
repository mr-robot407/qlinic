############################
# Lambda functions
############################

data "archive_file" "http" {
  type        = "zip"
  source_dir  = "${path.module}/../services/api/dist/http"
  output_path = "${path.module}/.build/http.zip"
}

data "archive_file" "ws" {
  type        = "zip"
  source_dir  = "${path.module}/../services/api/dist/ws"
  output_path = "${path.module}/.build/ws.zip"
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "api" {
  name               = "${local.name}-api"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "api_logs" {
  role       = aws_iam_role.api.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

data "aws_iam_policy_document" "api" {
  statement {
    sid = "Table"
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:DeleteItem",
      "dynamodb:Query",
      "dynamodb:ConditionCheckItem",
    ]
    resources = [aws_dynamodb_table.main.arn]
  }
  statement {
    sid       = "VapidKey"
    actions   = ["ssm:GetParameter"]
    resources = [aws_ssm_parameter.vapid_private_key.arn]
  }
  dynamic "statement" {
    for_each = var.ops_email == "" ? [] : [1]
    content {
      sid       = "LeadAlerts"
      actions   = ["sns:Publish"]
      resources = [aws_sns_topic.leads[0].arn]
    }
  }
  statement {
    sid       = "Broadcast"
    actions   = ["execute-api:ManageConnections"]
    resources = ["${aws_apigatewayv2_api.ws.execution_arn}/${aws_apigatewayv2_stage.ws.name}/POST/@connections/*"]
  }
}

resource "aws_iam_role_policy" "api" {
  name   = "${local.name}-api"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}

resource "aws_cloudwatch_log_group" "http" {
  name              = "/aws/lambda/${local.name}-http"
  retention_in_days = var.log_retention_days
}

resource "aws_cloudwatch_log_group" "ws" {
  name              = "/aws/lambda/${local.name}-ws"
  retention_in_days = var.log_retention_days
}

resource "aws_lambda_function" "http" {
  function_name    = "${local.name}-http"
  role             = aws_iam_role.api.arn
  runtime          = "nodejs20.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.http.output_path
  source_code_hash = data.archive_file.http.output_base64sha256
  memory_size      = 512
  timeout          = 15

  environment {
    variables = {
      TABLE_NAME              = aws_dynamodb_table.main.name
      FIREBASE_PROJECT_ID     = var.firebase_project_id
      WS_ENDPOINT             = "https://${aws_apigatewayv2_api.ws.id}.execute-api.${var.region}.amazonaws.com/${aws_apigatewayv2_stage.ws.name}"
      VAPID_PUBLIC_KEY        = var.vapid_public_key
      VAPID_PRIVATE_KEY_PARAM = aws_ssm_parameter.vapid_private_key.name
      VAPID_SUBJECT           = var.vapid_subject
      APP_URL                 = var.public_web_url != "" ? var.public_web_url : "https://${local.web_host}"
      LEADS_TOPIC_ARN         = var.ops_email == "" ? "" : aws_sns_topic.leads[0].arn
      NODE_OPTIONS            = "--enable-source-maps"
    }
  }

  depends_on = [aws_cloudwatch_log_group.http, aws_iam_role_policy_attachment.api_logs]
}

resource "aws_lambda_function" "ws" {
  function_name    = "${local.name}-ws"
  role             = aws_iam_role.api.arn
  runtime          = "nodejs20.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.ws.output_path
  source_code_hash = data.archive_file.ws.output_base64sha256
  memory_size      = 256
  timeout          = 10

  environment {
    variables = {
      TABLE_NAME   = aws_dynamodb_table.main.name
      NODE_OPTIONS = "--enable-source-maps"
    }
  }

  depends_on = [aws_cloudwatch_log_group.ws, aws_iam_role_policy_attachment.api_logs]
}

############################
# HTTP API
############################

resource "aws_apigatewayv2_api" "http" {
  name          = "${local.name}-http"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = concat(
      ["https://${aws_cloudfront_distribution.web.domain_name}"],
      local.has_domain ? ["https://${var.domain}", "https://www.${var.domain}"] : [],
      var.extra_allowed_origins,
    )
    allow_methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    allow_headers = ["authorization", "content-type"]
    max_age       = 3600
  }
}

resource "aws_apigatewayv2_authorizer" "staff" {
  api_id           = aws_apigatewayv2_api.http.id
  name             = "cognito-staff"
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]

  jwt_configuration {
    issuer   = "https://cognito-idp.${var.region}.amazonaws.com/${aws_cognito_user_pool.staff.id}"
    audience = [aws_cognito_user_pool_client.console.id]
  }
}

resource "aws_apigatewayv2_integration" "http" {
  api_id                 = aws_apigatewayv2_api.http.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.http.invoke_arn
  payload_format_version = "2.0"
}

locals {
  # Patient routes verify the Firebase token inside the Lambda.
  public_routes = [
    "GET /public/config",
    "POST /public/leads",
    "GET /public/clinics",
    "GET /public/clinics/{slug}",
    "POST /public/clinics/{slug}/tokens",
    "GET /public/clinics/{slug}/tokens/me",
    "POST /public/clinics/{slug}/tokens/me/cancel",
    "PUT /public/clinics/{slug}/tokens/me/push",
    "DELETE /public/clinics/{slug}/tokens/me/push",
  ]
  # Staff routes are rejected by API Gateway unless the Cognito ID token is valid.
  staff_routes = [
    "GET /clinic/queue",
    "POST /clinic/queue/next",
    "POST /clinic/queue/no-show",
    "POST /clinic/queue/pause",
    "POST /clinic/queue/undo",
    "POST /clinic/tokens/{no}/requeue",
    "POST /clinic/walk-ins",
    "PATCH /clinic/settings",
  ]
}

resource "aws_apigatewayv2_route" "public" {
  for_each  = toset(local.public_routes)
  api_id    = aws_apigatewayv2_api.http.id
  route_key = each.value
  target    = "integrations/${aws_apigatewayv2_integration.http.id}"
}

resource "aws_apigatewayv2_route" "staff" {
  for_each           = toset(local.staff_routes)
  api_id             = aws_apigatewayv2_api.http.id
  route_key          = each.value
  target             = "integrations/${aws_apigatewayv2_integration.http.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.staff.id
}

resource "aws_cloudwatch_log_group" "http_access" {
  name              = "/aws/apigateway/${local.name}-http"
  retention_in_days = var.log_retention_days
}

resource "aws_apigatewayv2_stage" "http" {
  api_id      = aws_apigatewayv2_api.http.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_burst_limit = 100
    throttling_rate_limit  = 50
  }

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.http_access.arn
    format = jsonencode({
      requestId = "$context.requestId"
      ip        = "$context.identity.sourceIp"
      route     = "$context.routeKey"
      status    = "$context.status"
      latency   = "$context.responseLatency"
      error     = "$context.authorizer.error"
    })
  }
}

resource "aws_lambda_permission" "http" {
  statement_id  = "AllowHttpApi"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.http.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}

############################
# WebSocket API (live queue screens)
############################

resource "aws_apigatewayv2_api" "ws" {
  name                       = "${local.name}-ws"
  protocol_type              = "WEBSOCKET"
  route_selection_expression = "$request.body.action"
}

resource "aws_apigatewayv2_integration" "ws" {
  api_id           = aws_apigatewayv2_api.ws.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.ws.invoke_arn
}

resource "aws_apigatewayv2_route" "ws" {
  for_each  = toset(["$connect", "$disconnect", "$default"])
  api_id    = aws_apigatewayv2_api.ws.id
  route_key = each.value
  target    = "integrations/${aws_apigatewayv2_integration.ws.id}"
}

resource "aws_apigatewayv2_stage" "ws" {
  api_id      = aws_apigatewayv2_api.ws.id
  name        = "live"
  auto_deploy = true

  default_route_settings {
    throttling_burst_limit = 200
    throttling_rate_limit  = 100
  }
}

resource "aws_lambda_permission" "ws" {
  statement_id  = "AllowWebSocketApi"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.ws.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.ws.execution_arn}/*/*"
}

############################
# "Set up my clinic" enquiries
############################

# SNS, not SES: the only recipient is Qlinik's own inbox, so this needs no domain
# identity, no DKIM records next to the live mail DNS, and no sandbox exit.
resource "aws_sns_topic" "leads" {
  count = var.ops_email == "" ? 0 : 1
  name  = "${local.name}-leads"
}

resource "aws_sns_topic_subscription" "leads_email" {
  count     = var.ops_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.leads[0].arn
  protocol  = "email"
  endpoint  = var.ops_email
}
