#!/bin/sh
# Keep a DuckDNS subdomain pointed at THIS machine's public IP.
# Use this when self-hosting the server (home machine / VPS) so friends can reach
# it at https://<your-subdomain>.duckdns.org.
#
# Usage:
#   DUCKDNS_DOMAIN=yoursub DUCKDNS_TOKEN=your-token ./scripts/duckdns-update.sh
#
# (DUCKDNS_DOMAIN is just the subdomain part, e.g. "pixelpoker" for
#  pixelpoker.duckdns.org. Find your token at https://www.duckdns.org.)

if [ -z "$DUCKDNS_DOMAIN" ] || [ -z "$DUCKDNS_TOKEN" ]; then
  echo "Set DUCKDNS_DOMAIN and DUCKDNS_TOKEN environment variables first." >&2
  exit 1
fi

echo "Updating DuckDNS '$DUCKDNS_DOMAIN' every 5 minutes (Ctrl+C to stop)..."
while true; do
  RESP=$(curl -s "https://www.duckdns.org/update?domains=${DUCKDNS_DOMAIN}&token=${DUCKDNS_TOKEN}&ip=")
  echo "$(date '+%H:%M:%S') duckdns: $RESP"
  sleep 300
done
