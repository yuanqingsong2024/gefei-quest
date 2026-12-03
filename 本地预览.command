#!/bin/zsh
cd -- "${0:A:h}" || exit 1
exec python3 tools/preview-local.py --open
