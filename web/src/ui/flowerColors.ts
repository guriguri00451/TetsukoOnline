// 桃色の壁・深緑の枠に馴染む淡めの花の色。docs/ui-design.md の「花の色は固定しない」に沿って候補だけ固定する。
export const FLOWER_COLORS: readonly string[] = [
  '#e8808a', // 赤
  '#f4a6c0', // ピンク
  '#fbf6ee', // 白
  '#f6dc7a', // 黄
  '#f5b074', // オレンジ
  '#b79ad6', // 紫
  '#8fb4e3', // 青
  '#a9d6a0', // 薄緑
];

/**
 * 花の飾り用の色を count 個選ぶ。隣り合う色は必ず異なる。
 * random は [0, 1) を返す関数。テストで固定できるよう引数で受ける。
 */
export function pickFlowerColors(random: () => number, count: number): string[] {
  const colors: string[] = [];
  for (let index = 0; index < count; index++) {
    const previous = colors[index - 1];
    // 直前の色を除いた候補から選ぶ（引き直しだと乱数の消費回数が不定になるため）
    const candidates = FLOWER_COLORS.filter((color) => color !== previous);
    const picked = Math.min(Math.floor(random() * candidates.length), candidates.length - 1);
    // 候補は 7 色以上あるので undefined にはならない。noUncheckedIndexedAccess を満たすための分岐
    const color = candidates[picked];
    if (color === undefined) throw new Error('flower color candidates are empty');
    colors.push(color);
  }
  return colors;
}
