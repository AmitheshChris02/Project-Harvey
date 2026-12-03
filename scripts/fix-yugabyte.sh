#!/usr/bin/env bash
set -e

fix_container() {
  local c="$1"
  echo "Fixing $c..."
  docker exec "$c" python3 -c '
import json

path = "/root/var/conf/yugabyted.conf"
with open(path) as f:
    conf = json.load(f)

# Clear existing max_clock_skew_usec if present
m_flags = [f for f in conf.get("master_flags", "").split(",") if f and not f.startswith("max_clock_skew_usec")]
m_flags.insert(0, "max_clock_skew_usec=5000000")
conf["master_flags"] = ",".join(m_flags)

t_flags = [f for f in conf.get("tserver_flags", "").split(",") if f and not f.startswith("max_clock_skew_usec")]
t_flags.insert(0, "max_clock_skew_usec=5000000")
conf["tserver_flags"] = ",".join(t_flags)

conf["join"] = None

with open(path, "w") as f:
    json.dump(conf, f, indent=4)
print("Config updated for", path)
'
}

fix_container yugabyte-org1
fix_container yugabyte-org2

echo "Restarting yugabyte containers..."
docker restart yugabyte-org1 yugabyte-org2
