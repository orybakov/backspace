// Each row is a background and four inks. Keep the order stable across releases.
const palette = [
  ['#7341DB', '#F8F6EF', '#FFE584', '#ADF8F4', '#FFCDEC'],
  ['#493183', '#FFE0B5', '#C9B6FF', '#FFABCA', '#9DF9D7'],
  ['#BEB0FE', '#251545', '#462385', '#492441', '#0D3852'],
  ['#4359C2', '#FFF7CB', '#B7FFDF', '#FFCEE5', '#F1F4FF'],
  ['#183D73', '#9DEAFF', '#FFCF88', '#FFACB4', '#F2F5FF'],
  ['#8FDCFF', '#1B2665', '#0B4450', '#552667', '#172638'],
  ['#0E827E', '#CFFFEA', '#FFF7BF', '#FFDFEE', '#F8F6EF'],
  ['#A6F0C3', '#184543', '#31275E', '#1F3525', '#603551'],
  ['#E1EE96', '#1D4233', '#603921', '#3E2761', '#383929'],
  ['#FFBA64', '#411C42', '#5D3017', '#182C56', '#0B4547'],
  ['#FFD19E', '#813530', '#472846', '#003F48', '#332641'],
  ['#FF9286', '#48223F', '#392355', '#482513', '#182A44'],
  ['#AD315E', '#FFE4A1', '#FFD3EA', '#EEFFFA', '#D3EEFF'],
  ['#FFBFDE', '#4E254D', '#702842', '#302662', '#153F40'],
  ['#343342', '#F8F6EF', '#BBA0FF', '#F7A585', '#85EDDD'],
  ['#E8E6DF', '#20212C', '#624396', '#17635D', '#9A424B'],
] as const;

export function defaultSilhouette(id: string) {
  // Use only the home ID: some compact user records omit the profile colour.
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  }
  const index = (hash ^ (hash >>> 16)) >>> 0;
  const [background, ...inks] = palette[index % palette.length]!;
  return { background, ink: inks[Math.floor(index / palette.length) % inks.length]! };
}
