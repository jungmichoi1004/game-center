#!/usr/bin/env bash
# 원브레인월드 합동 시험용 운영 도구 (트레이닝센터 brain-touch-games)
#   bash scripts/world-ops.sh status          — 읽기만: 스위치 상태 + 월드 회원 수 + 지급 기록 (D1 쓰기 없음)
#   bash scripts/world-ops.sh members-list    — 읽기만: 월드 회원 id·닉네임·상태 (시험 계정 확인용)
#   bash scripts/world-ops.sh grants          — 읽기만: 월드 지급 기록 (ref·금액·결과)
#   bash scripts/world-ops.sh members on|off  — MEMBERS_ONLY 를 1/0 으로 바꾸고 재배포 (켜기 전 월드에 알릴 것)
#   bash scripts/world-ops.sh api on|off      — WORLD_API_ON 을 1/0 으로 바꾸고 재배포 (켜기 전 월드에 알릴 것)
# 끄기는 값을 0 으로 넣는다(코드는 '1' 일 때만 켜짐). 비밀값은 출력하지 않는다.
set -euo pipefail
cd /home/user/webapp
source ~/.bashrc >/dev/null 2>&1 || true
P=https://brain-touch-games.pages.dev
DB=brain-touch-games-db
kst() { TZ=Asia/Seoul date '+%Y-%m-%d %H:%M:%S KST'; }

status() {
  echo "[$(kst)] /api/access: $(curl -s $P/api/access)"
  npx wrangler d1 execute $DB --remote --json --command "
    SELECT 'world_users' AS k, COUNT(*) AS v FROM users WHERE provider='world'
    UNION ALL SELECT 'world_hidden', COUNT(*) FROM users WHERE provider='world' AND hidden_at IS NOT NULL
    UNION ALL SELECT 'grants_' || status, COUNT(*) FROM world_grants GROUP BY status
    UNION ALL SELECT 'grants_total', COUNT(*) FROM world_grants
    UNION ALL SELECT 'job_' || name, last_run FROM world_jobs;" 2>/dev/null \
  | python3 -c "import sys,json; d=json.load(sys.stdin); [print('  %-16s %s'%(r['k'],r['v'])) for x in d for r in x.get('results',[])]"
}

flip() { # $1 name, $2 on|off
  local v; [ "$2" = on ] && v=1 || v=0
  echo "$v" | npx wrangler pages secret put "$1" --project-name brain-touch-games >/dev/null
  npm run build >/tmp/ops-build.log 2>&1
  local url; url=$(npx wrangler pages deploy dist --project-name brain-touch-games --branch main --commit-dirty=true 2>&1 | grep -o 'https://[a-z0-9]*\.brain-touch-games\.pages\.dev' | tail -1)
  echo "[$(kst)] $1=$v 재배포 완료 → $url"
  sleep 4; echo "  /api/access: $(curl -s $P/api/access)"
}

q() { npx wrangler d1 execute $DB --remote --json --command "$1" 2>/dev/null | python3 -c "
import sys,json
for x in json.load(sys.stdin):
  for r in x.get('results',[]): print('  ' + ' | '.join(f'{k}={v}' for k,v in r.items()))"; }

case "${1:-status}" in
  status) status ;;
  members-list) q "SELECT id, nickname, world_status, hidden_at, purge_after, datetime(created_at/1000,'unixepoch','+9 hours') AS created_kst FROM users WHERE provider='world' ORDER BY id" ;;
  grants) q "SELECT g.user_id, g.reason, g.amount, g.status, g.granted, g.limited, g.attempts, g.last_error, substr(g.ref,1,24)||'…' AS ref, datetime(g.updated_at/1000,'unixepoch','+9 hours') AS at_kst FROM world_grants g ORDER BY g.created_at" ;;
  members) flip MEMBERS_ONLY "${2:?on|off}" ;;
  api) flip WORLD_API_ON "${2:?on|off}" ;;
  *) echo "usage: $0 status | members on|off | api on|off"; exit 1 ;;
esac
