export interface HarborReading {
  offset: number;
  distance: number;
}

export function harborReading(tick: number): HarborReading {
  if (!Number.isInteger(tick) || tick < -40 || tick > 40) { throw new Error('靠岸位置应在左右 4 千米以内，步长为 0.1 千米。'); }
  return { offset: tick / 10, distance: Math.hypot(3, tick / 10) };
}

export function harborQuote(tick: number): string {
  const v = harborReading(tick);
  return '【最短航线 · 靠岸点 (' + v.offset.toFixed(1) + ', 0)】帆船在 (0, 3)，海岸是 x 轴，单位为千米。' +
    '当前航程约为 ' + v.distance.toFixed(3) + ' 千米。为什么垂直靠岸的距离最短？';
}

export function quotedHarborTick(text: string): number | undefined {
  const last = text.lastIndexOf('【最短航线');
  if (last < 0) { return undefined; }
  const match = /【最短航线 · 靠岸点 \((-?\d\.\d), 0\)】/.exec(text.slice(last));
  if (!match) { return undefined; }
  const tick = Math.round(Number(match[1]) * 10);
  return Math.abs(tick) <= 40 ? tick : undefined;
}
