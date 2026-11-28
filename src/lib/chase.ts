export const DAY = 86400000,
  IST = 19800000;
export function localDay(time: number) {
  return new Date(time + IST).toISOString().slice(0, 10);
}
export function dayStart(time: number) {
  return Date.parse(localDay(time)) - IST;
}
export function nextAllowed(time: number, start = 21, end = 9) {
  const midnight = dayStart(time),
    hour = (time - midnight) / 3600000;
  const blocked =
    start > end ? hour >= start || hour < end : hour >= start && hour < end;
  return blocked
    ? midnight + end * 3600000 + (start > end && hour >= start ? DAY : 0)
    : time;
}
export function intent(body: string) {
  const s = body.trim().toLowerCase();
  if (/^(stop|unsubscribe|बंद|रोकें)[.!\s]*$/u.test(s)) return "STOP";
  if (/tomorrow|कल|kal bhej/i.test(s)) return "PROMISE";
  if (/\bsent\b|भेज दिया|भेज दी|bhej diya/i.test(s)) return "SENT";
  return "OTHER";
}
export function inWindow(last: Date | null, now: number) {
  return !!last && now - last.getTime() < DAY && now >= last.getTime();
}
