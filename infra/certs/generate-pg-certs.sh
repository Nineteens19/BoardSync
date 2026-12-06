#!/usr/bin/env bash
set -euo pipefail

CERT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
umask 077

echo "Generating PostgreSQL TLS CA and server certificates in ${CERT_DIR}..."

# 1. Self-signed CA
openssl req -new -x509 -days 3650 -nodes -text \
  -out "${CERT_DIR}/ca.crt" \
  -keyout "${CERT_DIR}/ca.key" \
  -subj "/CN=BoardSync-PG-CA"

# 2. PostgreSQL server key + CSR + signed cert
openssl req -new -nodes -text \
  -out "${CERT_DIR}/server.csr" \
  -keyout "${CERT_DIR}/server.key" \
  -subj "/CN=postgres"

openssl x509 -req -in "${CERT_DIR}/server.csr" -days 825 \
  -CA "${CERT_DIR}/ca.crt" -CAkey "${CERT_DIR}/ca.key" -CAcreateserial \
  -out "${CERT_DIR}/server.crt"

rm -f "${CERT_DIR}/server.csr"
chmod 600 "${CERT_DIR}/ca.key" "${CERT_DIR}/server.key"
chmod 644 "${CERT_DIR}/ca.crt" "${CERT_DIR}/server.crt"

echo "PostgreSQL TLS certificates generated successfully."
