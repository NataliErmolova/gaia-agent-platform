#!/bin/sh
# Pinned upstream specs the code and validators use (kept out of this repo).
set -e; cd "$(dirname "$0")"
[ -d AP2 ] || git clone -q https://github.com/google-agentic-commerce/AP2 AP2
git -C AP2 checkout -q e1ea56d                                   # AP2 v0.2 SDK (ap2-sidecar installs it)
D=research/specs/ucp-2026-08-25
[ -d $D ] || git clone -q https://github.com/Universal-Commerce-Protocol/ucp $D
git -C $D checkout -q v2026-08-25                                # UCP 2026-08-25 schemas (validators read source/schemas)
echo "specs ready: AP2 @ e1ea56d, UCP @ v2026-08-25"
