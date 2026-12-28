# @license
# Copyright (c) Noldova.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

set -euo pipefail
HELPER=_build/development-app/chrome-sandbox
node src/noldova.desktop.build/src/services/desktop/development-binary.ts
if unshare -Ur true; then
  echo "Unprivileged user namespaces are allowed, so the specs start Electron with Chromium's sandbox."
  exit 0
fi
if ! { sudo --non-interactive chown root:root "$HELPER" && sudo --non-interactive chmod 4755 "$HELPER"; }; then
  echo "::error::This runner refuses unprivileged user namespaces and its user can't run sudo without a password, so the specs can't start Electron with Chromium's sandbox; the README says what a self-hosted runner needs."
  exit 1
fi
echo "Unprivileged user namespaces are refused, so the specs start Electron with Chromium's sandbox through its setuid helper, as the README says for npm start."
