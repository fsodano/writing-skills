#!/usr/bin/env bash
# Run every check in the repository. Requires python3 and Node 24.
#
#   ./check.sh            tests, then the mechanical doc checks without rendering
#   ./check.sh --render   also render every Mermaid diagram (downloads mermaid-cli)
#
# Set CHECK_DOC_PUPPETEER_CONFIG to a puppeteer config JSON when the renderer
# needs extra browser flags, as it does in a CI container.
#
# Skill files are not run through the phrase checks: they are rule catalogs that
# quote the phrases they ban on purpose.
set -euo pipefail
cd "$(dirname "$0")"

render=0
case "${1:-}" in
  "") ;;
  --render) render=1 ;;
  -h|--help) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  *) echo "usage: ./check.sh [--render]" >&2; exit 2 ;;
esac

echo "== Python syntax"
python3 -m py_compile skills/writing/scripts/check-doc.py

echo "== Regression tests"
node --test tests/*/*.test.mjs

echo "== Mechanical doc checks"
status=0
for file in README.md CONTRIBUTING.md agents/*.md evals/README.md tests/*/README.md; do
  echo "-- $file"
  if [ -n "${CHECK_DOC_PUPPETEER_CONFIG:-}" ]; then
    python3 skills/writing/scripts/check-doc.py "$file" \
      --puppeteer-config "$CHECK_DOC_PUPPETEER_CONFIG" || status=1
  elif [ "$render" -eq 1 ]; then
    python3 skills/writing/scripts/check-doc.py "$file" || status=1
  else
    python3 skills/writing/scripts/check-doc.py "$file" --no-render || status=1
  fi
done

if [ "$status" -ne 0 ]; then
  echo "== Some documents have findings (see above)" >&2
  exit 1
fi
echo "== All checks passed"
