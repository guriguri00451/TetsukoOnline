const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

export function recordingFileName(date: Date): string {
  const day = `${pad(date.getFullYear(), 4)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `tetsuko-online-${day}-${time}.webm`;
}
