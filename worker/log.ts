/** One JSON line per event, so the worker's output can be searched. */
export type Log = (event: string, fields?: Record<string, unknown>) => void;

export const log: Log = (event, fields = {}) => {
  // Errors keep their first line: the browser's messages carry long call logs.
  const plain = Object.fromEntries(Object.entries(fields).map(([key, value]) => [
    key,
    value instanceof Error ? value.message.split("\n")[0] : value,
  ]));
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...plain }));
};
