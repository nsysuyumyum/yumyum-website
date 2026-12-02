#!/usr/bin/env bash
# 本機用真的 PostgreSQL 測試報名函式：功能測試 + 幾百人同時搶名額
# 用法：bash tests/db/run_tests.sh [同時人數，預設 200]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$HERE/../.."
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
CLIENTS="${1:-200}"
DATA="$(mktemp -d /tmp/ympg.XXXX)"
PORT=55432
RUN=""
if [ "$(id -u)" = "0" ]; then id pgtest >/dev/null 2>&1 || useradd -m pgtest; chown pgtest "$DATA"; RUN="runuser -u pgtest --"; fi
$RUN "$PGBIN/initdb" -D "$DATA" -U postgres >/dev/null
$RUN "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp -c max_connections=$((CLIENTS + 20)) -c fsync=off" -l "$DATA/log" start >/dev/null
trap '$RUN "$PGBIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null; rm -rf "$DATA"' EXIT
PSQL="$PGBIN/psql -h /tmp -p $PORT -U postgres -q -v ON_ERROR_STOP=1"
$PSQL -c "create database ym" >/dev/null
for f in "$HERE/local_stub.sql" "$ROOT/supabase/schema.sql" "$HERE/local_grants.sql" "$HERE/seed.sql"; do $PSQL -d ym -f "$f" >/dev/null; done
echo "=== 功能測試 ==="
$PSQL -d ym -t -f "$HERE/functional.sql" 2>&1 | grep -E "✅|❌|🎉|ERROR|lottery" | sed 's/^ *//'
echo
echo "=== 壓力測試：$CLIENTS 人同時搶 24 個名額（500 個帳號隨機搶，共 $((CLIENTS * 10)) 次請求）==="
START=$(date +%s.%N)
"$PGBIN/pgbench" -h /tmp -p $PORT -U postgres -n -c "$CLIENTS" -j 8 -t 10 -f "$HERE/race.pgbench" ym 2>&1 | grep -E "number of transactions actually processed|failed|latency average|tps"
$PSQL -d ym -t -c "
  select '有效報名：' || count(*) || ' 筆（名額 24）', '不同的人：' || count(distinct user_id) || ' 人'
  from registrations where session_id = 'race1' and status <> 'cancelled';" | sed 's/^ *//'
$PSQL -d ym -t -c "
  select case when count(*) = 24 and count(distinct user_id) = 24 then '🎉 沒有超賣、沒有重複報名' else '❌ 名額有問題' end
  from registrations where session_id = 'race1' and status <> 'cancelled';" | sed 's/^ *//'
