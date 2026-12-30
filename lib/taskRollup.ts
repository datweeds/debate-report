// A task's status from its sub-tasks' (shared by the server and the browser).
// Cancelled sub-tasks don't hold a task open. Complete only when every sub-task
// is complete or cancelled (and at least one is complete); Cancelled when they
// all are; New until any is started or done; Paused when everything still open
// is paused; otherwise In progress. null: no sub-tasks, so the task keeps its own.
export function rollupStatus(statuses: string[]): string | null {
  if (!statuses.length) return null;
  const open = statuses.filter(s => s !== 'complete' && s !== 'cancelled');
  if (!open.length) return statuses.includes('complete') ? 'complete' : 'cancelled';
  if (!statuses.includes('complete') && open.every(s => s === 'new')) return 'new';
  if (open.every(s => s === 'paused')) return 'paused';
  return 'in_progress';
}

/** "2 of 5 done" counts (cancelled ones left out). */
export function subtaskProgress(statuses: string[]) {
  const counted = statuses.filter(s => s !== 'cancelled');
  return { done: counted.filter(s => s === 'complete').length, total: counted.length };
}
