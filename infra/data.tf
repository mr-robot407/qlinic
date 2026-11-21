locals {
  name = "qlinic-${var.env}"
}

# One table for clinics, daily sessions, tokens, phone locks and WebSocket connections.
# Key layout is documented in services/api/src/repo/dynamo.ts.
resource "aws_dynamodb_table" "main" {
  name         = local.name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "sk"
    type = "S"
  }

  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }

  deletion_protection_enabled = var.env == "prod"
}

resource "aws_ssm_parameter" "vapid_private_key" {
  name        = "/${local.name}/vapid-private-key"
  description = "Web Push private key for Qlinik turn alerts"
  type        = "SecureString"
  value       = var.vapid_private_key
}
