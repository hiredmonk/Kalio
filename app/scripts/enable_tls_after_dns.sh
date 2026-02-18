#!/usr/bin/env bash
set -euo pipefail

DOMAIN="kallio.clawflip.shop"
EMAIL="${1:-<LETSENCRYPT_EMAIL>}"

if [[ "$EMAIL" == "<LETSENCRYPT_EMAIL>" ]]; then
  echo "Usage: $0 your-email@example.com"
  exit 1
fi

sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect
sudo nginx -t
sudo systemctl reload nginx

echo "TLS enabled for https://$DOMAIN"
