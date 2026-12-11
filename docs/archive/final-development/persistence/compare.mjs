import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('./', import.meta.url));
const read = phase => JSON.parse(readFileSync(root + 'rows-' + phase + '.json','utf8'));
const previous = read('before'), current = read(process.argv[2]);
const throttleExplained=JSON.parse(readFileSync(root+'throttle-explanation.json','utf8')).explained;
const result = {};
for (const category of ['mysql','mongo']) {
  result[category] = {};
  for (const [table, rows] of Object.entries(previous[category])) {
    const remaining = new Map();
    for(const row of current[category][table] ?? []) remaining.set(row,(remaining.get(row) ?? 0)+1);
    let missing = 0;
    for(const row of rows) {
      const count = remaining.get(row) ?? 0;
      if(count) remaining.set(row,count-1); else missing++;
    }
    result[category][table] = {before:rows.length,after:current[category][table]?.length ?? 0,missingOrChanged:missing};
  }
}
result.redis = {before:previous.redis.length,after:current.redis.length};
writeFileSync(root + 'preservation-' + process.argv[2] + '.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
if(Object.entries(result.mysql).some(([table,v])=>v.missingOrChanged && !(table==='login_attempts' && v.missingOrChanged===1 && throttleExplained)) || Object.values(result.mongo).some(v=>v.missingOrChanged)) process.exitCode=1;
