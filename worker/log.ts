/** What the program shows: a line with the time for a person, and with --verbose also one JSON line per event. */
export const say = (text: string) => {
  const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  console.log(`${time}  ${text}`);
};

export type Log = (event: string, fields?: Record<string, unknown>) => void;
export const silent: Log = () => undefined;

export const log: Log = (event, fields = {}) => {
  // Errors keep their first line: the browser's messages carry long call logs.
  const plain = Object.fromEntries(Object.entries(fields).map(([key, value]) => [
    key,
    value instanceof Error ? value.message.split("\n")[0] : value,
  ]));
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...plain }));
};
