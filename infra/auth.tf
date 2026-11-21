# Clinic staff sign-in. Patients sign in with Firebase Phone Auth instead.
resource "aws_cognito_user_pool" "staff" {
  name = "${local.name}-staff"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "OFF"
  deletion_protection      = var.env == "prod" ? "ACTIVE" : "INACTIVE"

  # Only Qlinik creates staff accounts (scripts/create-clinic.ts).
  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  password_policy {
    minimum_length                   = 10
    require_lowercase                = true
    require_uppercase                = false
    require_numbers                  = true
    require_symbols                  = false
    temporary_password_validity_days = 7
  }

  # Which clinic this receptionist runs. Read by the API from the ID token.
  schema {
    name                     = "clinicId"
    attribute_data_type      = "String"
    mutable                  = true
    developer_only_attribute = false
    string_attribute_constraints {
      min_length = 1
      max_length = 64
    }
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  lifecycle {
    # Cognito does not allow schema changes after creation.
    ignore_changes = [schema]
  }
}

resource "aws_cognito_user_pool_client" "console" {
  name         = "${local.name}-console"
  user_pool_id = aws_cognito_user_pool.staff.id

  generate_secret               = false
  prevent_user_existence_errors = "ENABLED"
  explicit_auth_flows           = ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]

  # Staff can read their clinic but never change it themselves.
  read_attributes  = ["email", "email_verified", "custom:clinicId"]
  write_attributes = ["email"]

  id_token_validity      = 60
  access_token_validity  = 60
  refresh_token_validity = 30
  token_validity_units {
    id_token      = "minutes"
    access_token  = "minutes"
    refresh_token = "days"
  }
}
