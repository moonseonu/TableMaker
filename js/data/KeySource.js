// Key 열(번역 키 등)의 앞부분 만들기 (화면과 상관없는 부분).
// 열의 keySrc = {table, sep, cols}: 원본 테이블의 줄마다 고른 열 값을 구분 문자로 이어 붙이고 끝에도 구분 문자를 붙인다 → 10001011.CornSeed.
// 칸에는 앞부분 + 사용자가 적은 뒷부분(Text_En)이 통째로 들어간다. 그래서 따로 기억하지 않고, 그릴 때 원본에서 앞부분을 다시 만들어
// 칸 값이 어느 앞부분으로 시작하는지 찾는다(split). 원본의 이름이 바뀌어 맞는 앞부분이 없으면 칸 전체가 그냥 글자로 보인다
export class KeySource {
  // 원본 줄 하나의 앞부분. ID 열은 JSON에 나가는 값으로(숫자 접두사 합친 121001 · 'JSON에 포함'이면 item_1001). 고른 열 중 빈 칸이 있으면 ''
  static base(o, idx, sep, r) {
    const parts = idx.map(i => o.cols[i].id ? (r[i] === '' ? '' : String(o.idOut(r[i]))) : r[i].trim());
    return parts.some(p => p === '') ? '' : parts.join(sep) + sep;
  }

  // 원본의 줄마다 앞부분 (원본 줄 순서, 겹치는 것은 한 번). 원본이 없거나 고른 열이 없으면 []
  static bases(wb, src) {
    const o = src && src.table && wb.findByName(src.table);
    const idx = o ? (src.cols || []).map(n => o.cols.findIndex(c => c.name === n)).filter(i => i >= 0) : [];
    if (!idx.length || !src.sep) return [];
    return [...new Set(o.rows.map(r => KeySource.base(o, idx, src.sep, r)).filter(Boolean))];
  }

  // 칸 값이 시작하는 앞부분 중 가장 긴 것 (없으면 ''). 앞부분은 구분 문자로 끝나니 구분 문자 자리만 본다
  static split(v, set, sep) {
    let best = '';
    for (let i = v.indexOf(sep); i >= 0; i = v.indexOf(sep, i + 1)) {
      const b = v.slice(0, i + sep.length);
      if (set.has(b)) best = b;
    }
    return best;
  }
}
