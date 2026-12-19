import { z } from 'zod';

// ゲストの見た目のカタログ。web・glb の検証・UI はすべてここを見る（ID を足すときは guest-parts.glb のノード名も揃える）。

export const HAIR_IDS = [
  'short',
  'afro',
  'regent',
  'chonmage',
  'mohawk',
  'moriage',
  'bald',
] as const;
export const TOP_IDS = [
  'tshirt',
  'labcoat',
  'happi',
  'montsuki',
  'jersey',
  'tuxedo',
  'spacesuit',
] as const;
export const HEAD_ACC_IDS = ['silkhat', 'crown', 'hardhat', 'catears', 'partyhat'] as const;
export const FACE_ACC_IDS = ['round_glasses', 'hana_megane', 'star_sunglasses'] as const;
export const EAR_ACC_IDS = ['hoop', 'stud'] as const;
export const HAND_ACC_IDS = ['bouquet', 'sensu', 'mic', 'temiyage', 'bear'] as const;

export type HairId = (typeof HAIR_IDS)[number];
export type TopId = (typeof TOP_IDS)[number];
export type HeadAccId = (typeof HEAD_ACC_IDS)[number];
export type FaceAccId = (typeof FACE_ACC_IDS)[number];
export type EarAccId = (typeof EAR_ACC_IDS)[number];
export type HandAccId = (typeof HAND_ACC_IDS)[number];

export const HAIR_LABELS: Record<HairId, string> = {
  short: 'ふつう',
  afro: 'アフロ',
  regent: 'リーゼント',
  chonmage: 'ちょんまげ',
  mohawk: 'モヒカン',
  moriage: '盛り髪',
  bald: 'スキンヘッド',
};
export const TOP_LABELS: Record<TopId, string> = {
  tshirt: 'Tシャツ',
  labcoat: '白衣',
  happi: '法被',
  montsuki: '紋付き',
  jersey: 'ジャージ',
  tuxedo: 'タキシード',
  spacesuit: '宇宙服',
};
export const HEAD_ACC_LABELS: Record<HeadAccId, string> = {
  silkhat: 'シルクハット',
  crown: '王冠',
  hardhat: '工事ヘルメット',
  catears: 'ネコ耳',
  partyhat: 'パーティー帽',
};
export const FACE_ACC_LABELS: Record<FaceAccId, string> = {
  round_glasses: '丸メガネ',
  hana_megane: '鼻メガネ',
  star_sunglasses: '星形サングラス',
};
export const EAR_ACC_LABELS: Record<EarAccId, string> = {
  hoop: 'フープ',
  stud: 'ピアス',
};
export const HAND_ACC_LABELS: Record<HandAccId, string> = {
  bouquet: '花束',
  sensu: '扇子',
  mic: 'マイク',
  temiyage: '菓子折り',
  bear: 'くまのぬいぐるみ',
};

export interface PaletteColor {
  hex: string;
  label: string;
}

export const HAIR_COLORS: readonly PaletteColor[] = [
  { hex: '#1f1a17', label: '黒' },
  { hex: '#4a3326', label: '焦げ茶' },
  { hex: '#7a5232', label: '茶' },
  { hex: '#b58a4f', label: '栗色' },
  { hex: '#d9b878', label: '金' },
  { hex: '#a8a8a8', label: '銀' },
  { hex: '#a3402f', label: '赤茶' },
  { hex: '#5b6f9a', label: '青灰' },
  { hex: '#e0609c', label: 'ピンク' },
  { hex: '#58b86a', label: '緑' },
];

export const TOP_COLORS: readonly PaletteColor[] = [
  { hex: '#f2efe6', label: '生成り' },
  { hex: '#2b2b2f', label: '墨' },
  { hex: '#c8463d', label: '朱' },
  { hex: '#e08a3c', label: '橙' },
  { hex: '#e3c04a', label: '黄' },
  { hex: '#5f9b5a', label: '若草' },
  { hex: '#3f7f8f', label: '青緑' },
  { hex: '#3f5fa0', label: '藍' },
  { hex: '#7a5aa0', label: '藤' },
  { hex: '#d98aa6', label: '桃' },
];

export const SKIN_COLORS: readonly PaletteColor[] = [
  { hex: '#ffe0cc', label: '明るい' },
  { hex: '#f5cba7', label: '肌色' },
  { hex: '#e0ac81', label: '小麦' },
  { hex: '#c68c5e', label: '褐色' },
  { hex: '#8d5a3b', label: '濃い褐色' },
  { hex: '#5e3b27', label: '深い褐色' },
];

// Torso の X・Z スケール（Y は変えない）。
export const BUILD_SCALES = [0.9, 1.0, 1.12] as const;
export const BUILD_LABELS = ['細め', 'ふつう', 'がっしり'] as const;
// アバターのルートの Y スケール（横は変えない。頭は Neck で打ち消す）。
export const HEIGHT_SCALES = [0.8, 1.0, 1.25] as const;
export const HEIGHT_LABELS = ['低め', 'ふつう', '高め'] as const;

const paletteIndex = (palette: readonly PaletteColor[]) =>
  z
    .number()
    .int()
    .min(0)
    .max(palette.length - 1);

const scaleIndex = (scales: readonly number[]) =>
  z
    .number()
    .int()
    .min(0)
    .max(scales.length - 1);

export const guestLookSchema = z.strictObject({
  hair: z.enum(HAIR_IDS),
  hairColor: paletteIndex(HAIR_COLORS),
  top: z.enum(TOP_IDS),
  topColor: paletteIndex(TOP_COLORS),
  skin: paletteIndex(SKIN_COLORS),
  headAcc: z.enum([...HEAD_ACC_IDS, 'none']),
  faceAcc: z.enum([...FACE_ACC_IDS, 'none']),
  earAcc: z.enum([...EAR_ACC_IDS, 'none']),
  handAcc: z.enum([...HAND_ACC_IDS, 'none']),
  build: scaleIndex(BUILD_SCALES),
  height: scaleIndex(HEIGHT_SCALES),
});

export type GuestLook = z.infer<typeof guestLookSchema>;

export const DEFAULT_GUEST_LOOK: GuestLook = {
  hair: 'short',
  hairColor: 0,
  top: 'tshirt',
  topColor: 0,
  skin: 1,
  headAcc: 'none',
  faceAcc: 'none',
  earAcc: 'none',
  handAcc: 'none',
  build: 1,
  height: 1,
};

// 乱数 1 回につき 1 項目。呼び出し順が結果を決めるので、順序を変えると同じ乱数でも結果が変わる。
export function randomGuestLook(random: () => number): GuestLook {
  const pickIndex = (length: number): number =>
    Math.min(length - 1, Math.max(0, Math.floor(random() * length)));
  const pick = <T>(items: readonly T[]): T => items[pickIndex(items.length)] as T;
  // アクセサリーは 'none' を選択肢の先頭に含め、付けない人も一定割合で出るようにする。
  const pickOrNone = <T extends string>(ids: readonly T[]): T | 'none' => pick(['none', ...ids]);

  return {
    hair: pick(HAIR_IDS),
    hairColor: pickIndex(HAIR_COLORS.length),
    top: pick(TOP_IDS),
    topColor: pickIndex(TOP_COLORS.length),
    skin: pickIndex(SKIN_COLORS.length),
    headAcc: pickOrNone(HEAD_ACC_IDS),
    faceAcc: pickOrNone(FACE_ACC_IDS),
    earAcc: pickOrNone(EAR_ACC_IDS),
    build: pickIndex(BUILD_SCALES.length),
    height: pickIndex(HEIGHT_SCALES.length),
    handAcc: pickOrNone(HAND_ACC_IDS),
  };
}
