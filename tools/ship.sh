#!/usr/bin/env bash
# tools/ship.sh - one-command check -> precache -> verify -> commit -> push -> live poll -> live smoke test.
#
#   bash tools/ship.sh "Commit message"
#   bash tools/ship.sh "msg" --times 10:15:54,10:15:56     verify only these timestamps locally
#   bash tools/ship.sh "msg" --mobile                      also run the 390x844 mobile check
#   bash tools/ship.sh "msg" --skip-verify                 skip the local verify step
#   bash tools/ship.sh "msg" --no-push                     stop after committing (dry run of the git side)
set -euo pipefail
cd "$(dirname "$0")/.."
T0=$(date +%s.%N)
LIVE="https://markandey.github.io/clock-studio/"

MSG=""; SKIP_VERIFY=0; MOBILE=0; TIMES=""; PUSH=1
while [ $# -gt 0 ]; do
  case "$1" in
    --skip-verify) SKIP_VERIFY=1 ;;
    --mobile) MOBILE=1 ;;
    --no-push) PUSH=0 ;;
    --times) TIMES="$2"; shift ;;
    --times=*) TIMES="${1#--times=}" ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) MSG="$1" ;;
  esac
  shift
done
[ -n "$MSG" ] || MSG="Clock Studio update"

step() { printf '\n== %s\n' "$*"; }
fail() { printf '\nSHIP FAILED: %s\n' "$*"; exit 1; }

step "1/7 syntax check js/*.js"
for f in js/*.js js/vendor/*.js sw.template.js; do [ -f "$f" ] && node --check "$f" || fail "syntax error in $f"; done
echo "   ok"

step "2/7 rebuild sw.js precache"
python3 tools/build_precache.py
node --check sw.js || fail "syntax error in generated sw.js"
HASH=$(sed -n 's/.*precache-version: \([0-9a-f]*\).*/\1/p' sw.js | head -1)
[ -n "$HASH" ] || fail "could not read sw.js cache hash"
echo "   sw.js cache hash: $HASH"

VTIME="skipped"
if [ "$SKIP_VERIFY" = 1 ]; then
  step "3/7 local verify skipped (--skip-verify)"
else
  step "3/7 local verify"
  VARGS=(); [ -n "$TIMES" ] && VARGS+=(--times "$TIMES"); [ "$MOBILE" = 1 ] && VARGS+=(--mobile)
  TV=$(date +%s.%N)
  node tools/verify.mjs "${VARGS[@]}" || fail "local verify failed (nothing pushed)"
  VTIME=$(awk -v a="$TV" -v b="$(date +%s.%N)" 'BEGIN{printf "%.2fs", b-a}')
fi

step "4/7 stage production files only"
PATHS=()
for p in index.html manifest.webmanifest sw.js sw.template.js css js assets icons fonts tools .gitignore .nojekyll; do
  [ -e "$p" ] && PATHS+=("$p")
done
git add -A -- "${PATHS[@]}"
git diff --cached --name-only | sed 's/^/   staged: /'

step "5/7 commit & push"
if ! git diff --cached --quiet; then
  git commit -q -m "$MSG"
  echo "   committed: $(git log -1 --oneline)"
else
  echo "   nothing new to commit"
fi
SHA=$(git rev-parse --short HEAD)
PROP="n/a"
if [ "$PUSH" = 1 ]; then
  PREV_SHA=$(git rev-parse origin/main 2>/dev/null || echo "")
  git push -q origin HEAD:main || fail "git push failed"
  echo "   pushed $SHA to origin/main"

  step "6/7 poll live sw.js for $HASH (every 3s, up to 90s)"
  PROBE=""
  HEXPR='s/.*precache-version: \([0-9a-f]*\).*/\1/p'
  PREVHASH=$( [ -n "$PREV_SHA" ] && git show "$PREV_SHA:sw.js" 2>/dev/null | sed -n "$HEXPR" | head -1)
  if [ "$PREVHASH" = "$HASH" ]; then
    PROBE=$(git diff --name-only "$PREV_SHA" HEAD 2>/dev/null | grep -Ev '^(tests/|docs/|\.)' | while read -r f; do [ -f "$f" ] && echo "$f" && break; done)
    [ -n "$PROBE" ] && echo "   sw.js hash unchanged by this push; also probing content of $PROBE"
  fi
  TP=$(date +%s.%N); LIVEHASH=""
  while :; do
    LIVEHASH=$(curl -fsSL -H 'Cache-Control: no-cache' "$LIVE/sw.js?cb=$(date +%s%N)" 2>/dev/null | sed -n 's/.*precache-version: \([0-9a-f]*\).*/\1/p' | head -1 || true)
    EL=$(awk -v a="$TP" -v b="$(date +%s.%N)" 'BEGIN{printf "%.0f", b-a}')
    # If this push did not change the sw.js hash (e.g. only tools/ or docs changed), also wait until a
    # changed file is actually served with the pushed content, otherwise the poll passes instantly.
    CONTENT_OK=1
    if [ -n "$PROBE" ]; then
      curl -fsSL -H 'Cache-Control: no-cache' "$LIVE/$PROBE?cb=$(date +%s%N)" 2>/dev/null | cmp -s - "$PROBE" || CONTENT_OK=0
    fi
    if [ "$LIVEHASH" = "$HASH" ] && [ "$CONTENT_OK" = 1 ]; then PROP=$(awk -v a="$TP" -v b="$(date +%s.%N)" 'BEGIN{printf "%.1fs", b-a}'); echo "   live after $PROP"; break; fi
    if [ "$EL" -ge 90 ]; then fail "live sw.js still '$LIVEHASH' after ${EL}s (expected $HASH); commit $SHA pushed"; fi
    sleep 3
  done

  step "7/7 live smoke test"
  node tools/verify.mjs --live --times "${TIMES:-10:15:56}" --out verify-out/live || fail "live smoke test failed"
else
  echo "   push skipped (--no-push)"
fi

TOTAL=$(awk -v a="$T0" -v b="$(date +%s.%N)" 'BEGIN{printf "%.1fs", b-a}')
LIVESW=$(curl -fsSL "$LIVE/sw.js?cb=$(date +%s%N)" 2>/dev/null | sed -n 's/.*precache-version: \([0-9a-f]*\).*/\1/p' | head -1 || true)
cat <<EOF

================ SHIP SUMMARY ================
 commit:            $SHA  $(git log -1 --format=%s)
 built sw.js:       $HASH
 live sw.js:        ${LIVESW:-unknown}
 local verify:      $VTIME
 Pages propagation: $PROP
 total elapsed:     $TOTAL
 contact sheet:     $(pwd)/verify-out/sheet.png
 site:              $LIVE
==============================================
EOF
