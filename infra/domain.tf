# Custom domain (optional). Set `domain = "qlinik.in"` in terraform.tfvars.
#   qlinik.in      → web app (CloudFront)      www.qlinik.in → redirects to qlinik.in
#   api.qlinik.in  → HTTP API                  ws.qlinik.in  → WebSocket API
#
# First time: create the zone, point the registrar at it, then apply everything (see README).
#   terraform -chdir=infra apply -target=aws_route53_zone.main
#   terraform -chdir=infra output name_servers   → paste into GoDaddy → Nameservers → custom

locals {
  has_domain = var.domain != ""
  web_host   = local.has_domain ? var.domain : aws_cloudfront_distribution.web.domain_name
  api_host   = "api.${var.domain}"
  ws_host    = "ws.${var.domain}"
}

resource "aws_route53_zone" "main" {
  count = local.has_domain ? 1 : 0
  name  = var.domain
}

############################
# Certificates (CloudFront needs us-east-1; API Gateway needs the API's region)
############################

resource "aws_acm_certificate" "web" {
  count                     = local.has_domain ? 1 : 0
  provider                  = aws.us_east_1
  domain_name               = var.domain
  subject_alternative_names = ["www.${var.domain}"]
  validation_method         = "DNS"
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate" "api" {
  count                     = local.has_domain ? 1 : 0
  domain_name               = local.api_host
  subject_alternative_names = [local.ws_host]
  validation_method         = "DNS"
  lifecycle {
    create_before_destroy = true
  }
}

locals {
  cert_validations = local.has_domain ? {
    for dvo in concat(tolist(aws_acm_certificate.web[0].domain_validation_options), tolist(aws_acm_certificate.api[0].domain_validation_options)) :
    dvo.domain_name => dvo
  } : {}
}

resource "aws_route53_record" "cert_validation" {
  for_each        = local.cert_validations
  zone_id         = aws_route53_zone.main[0].zone_id
  name            = each.value.resource_record_name
  type            = each.value.resource_record_type
  records         = [each.value.resource_record_value]
  ttl             = 300
  allow_overwrite = true
}

# These wait until the registrar points at Route 53 and the certificates are issued.
resource "aws_acm_certificate_validation" "web" {
  count                   = local.has_domain ? 1 : 0
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.web[0].arn
  validation_record_fqdns = [for d in [var.domain, "www.${var.domain}"] : aws_route53_record.cert_validation[d].fqdn]
}

resource "aws_acm_certificate_validation" "api" {
  count                   = local.has_domain ? 1 : 0
  certificate_arn         = aws_acm_certificate.api[0].arn
  validation_record_fqdns = [for d in [local.api_host, local.ws_host] : aws_route53_record.cert_validation[d].fqdn]
}

############################
# www → apex redirect
############################

resource "aws_cloudfront_function" "www_redirect" {
  count   = local.has_domain ? 1 : 0
  name    = "${local.name}-www-redirect"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-JS
    function handler(event) {
      var req = event.request;
      if (req.headers.host && req.headers.host.value.indexOf('www.') === 0) {
        var qs = Object.keys(req.querystring).map(function (k) { return k + '=' + req.querystring[k].value; }).join('&');
        return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: 'https://${var.domain}' + req.uri + (qs ? '?' + qs : '') } } };
      }
      return req;
    }
  JS
}

############################
# API custom domains
############################

resource "aws_apigatewayv2_domain_name" "api" {
  count       = local.has_domain ? 1 : 0
  domain_name = local.api_host
  domain_name_configuration {
    certificate_arn = aws_acm_certificate_validation.api[0].certificate_arn
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }
}

resource "aws_apigatewayv2_api_mapping" "api" {
  count       = local.has_domain ? 1 : 0
  api_id      = aws_apigatewayv2_api.http.id
  domain_name = aws_apigatewayv2_domain_name.api[0].id
  stage       = aws_apigatewayv2_stage.http.id
}

resource "aws_apigatewayv2_domain_name" "ws" {
  count       = local.has_domain ? 1 : 0
  domain_name = local.ws_host
  domain_name_configuration {
    certificate_arn = aws_acm_certificate_validation.api[0].certificate_arn
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }
}

resource "aws_apigatewayv2_api_mapping" "ws" {
  count       = local.has_domain ? 1 : 0
  api_id      = aws_apigatewayv2_api.ws.id
  domain_name = aws_apigatewayv2_domain_name.ws[0].id
  stage       = aws_apigatewayv2_stage.ws.id
}

############################
# DNS records
############################

resource "aws_route53_record" "web" {
  for_each = local.has_domain ? toset(flatten([for n in [var.domain, "www.${var.domain}"] : [for t in ["A", "AAAA"] : "${n}|${t}"]])) : toset([])
  zone_id  = aws_route53_zone.main[0].zone_id
  name     = split("|", each.key)[0]
  type     = split("|", each.key)[1]
  alias {
    name                   = aws_cloudfront_distribution.web.domain_name
    zone_id                = aws_cloudfront_distribution.web.hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "api" {
  for_each = local.has_domain ? { api = aws_apigatewayv2_domain_name.api[0], ws = aws_apigatewayv2_domain_name.ws[0] } : {}
  zone_id  = aws_route53_zone.main[0].zone_id
  name     = each.value.domain_name
  type     = "A"
  alias {
    name                   = each.value.domain_name_configuration[0].target_domain_name
    zone_id                = each.value.domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }
}
