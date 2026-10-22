export const continentNames: Record<string, string> = {
  AS: '亚洲',
  EU: '欧洲',
  AF: '非洲',
  NA: '北美洲',
  SA: '南美洲',
  OC: '大洋洲',
  AN: '南极洲',
};
const names = new Intl.DisplayNames(['zh-CN'], { type: 'region' });
export const countryName = (code: string) => {
  try {
    return names.of(code) || code;
  } catch {
    return code;
  }
};

export const airlineGroupKey = (f: { airline: string; airlineId: string; date: string }) =>
  f.airlineId || `unresolved:${f.date}:${f.airline}`;
