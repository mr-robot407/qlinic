variable "env" {
  description = "Environment name, e.g. prod or staging"
  type        = string
  default     = "prod"
}

variable "region" {
  description = "AWS region (Mumbai is closest to Kashmir)"
  type        = string
  default     = "ap-south-1"
}

# Firebase Phone Auth (patient OTP). These are public web config values, not secrets.
variable "firebase_project_id" {
  type = string
}
variable "firebase_api_key" {
  type = string
}
variable "firebase_auth_domain" {
  type = string
}
variable "firebase_app_id" {
  type = string
}

# Web Push (turn alerts). Generate with: npx web-push generate-vapid-keys --json
variable "vapid_public_key" {
  type = string
}
variable "vapid_private_key" {
  type      = string
  sensitive = true
}
variable "vapid_subject" {
  description = "Contact for push services, mailto: or https:"
  type        = string
  default     = "mailto:hello@qlinik.in"
}

variable "domain" {
  description = "Custom domain, e.g. qlinik.in. Leave empty to use the CloudFront and API Gateway URLs."
  type        = string
  default     = ""
}

variable "extra_allowed_origins" {
  description = "Extra browser origins allowed to call the API (e.g. a custom domain, or http://localhost:5173 for dev against AWS)"
  type        = list(string)
  default     = ["http://localhost:5173"]
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "public_web_url" {
  description = "Where the site is actually served, e.g. https://qlinik.in when the frontend is hosted outside this stack (Amplify). Defaults to this stack's own web host."
  type        = string
  default     = ""
}

variable "ops_email" {
  description = "Where \"set up my clinic\" enquiries are emailed. Empty disables the notification; the lead is still stored."
  type        = string
  default     = ""
}
