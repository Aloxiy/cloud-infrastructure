#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p runtime/reports
docker compose up -d --build
docker compose exec -T ollama ollama pull qwen3:1.7b
until curl -fsS http://127.0.0.1:5678/healthz/readiness >/dev/null; do sleep 3; done
docker compose exec -T n8n n8n import:credentials --input=/work/ollama-credential.json
docker compose exec -T n8n n8n import:workflow --input=/work/workflow.json
docker compose exec -T n8n n8n publish:workflow --id=TM12SaleReadiness
docker compose restart n8n
