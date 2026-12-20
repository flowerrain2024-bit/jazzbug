"""Print the Weimar Jazz Database tables, columns and a sample row. Usage: python -I wjd_schema.py <wjazzd.db>"""
import sqlite3, sys
sys.stdout.reconfigure(encoding='utf-8')
c = sqlite3.connect(sys.argv[1])
for (t,) in c.execute("select name from sqlite_master where type='table'"):
    cols = [x[1] for x in c.execute(f'pragma table_info({t})')]
    n = c.execute(f'select count(*) from {t}').fetchone()[0]
    row = c.execute(f'select * from {t} limit 1').fetchone()
    print(f'{t} ({n}): {cols}\n   e.g. {row}')
print(c.execute("select type, count(*) from sections group by type").fetchall())
