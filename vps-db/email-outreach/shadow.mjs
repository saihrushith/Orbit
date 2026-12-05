// Takes a read-only snapshot on stdin. Output contains counts only.
import { readFileSync } from 'node:fs';
import { planOutreach } from './planner.mjs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const plan = planOutreach({ ...input, now: input.now ? new Date(input.now) : new Date() });
const counts = {};
for (const row of plan.decisions) {
  const list = counts[row.list] ??= {};
  const step = list[row.step] ??= {};
  step[row.reason] = (step[row.reason] ?? 0) + 1;
}
console.log(JSON.stringify({ today: plan.today, cadenceSeconds: plan.cadenceSeconds, canSend: plan.canSend, counts }, null, 2));
