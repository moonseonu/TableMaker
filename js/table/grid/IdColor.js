// ID 색 구분 (화면만, JSON에는 영향 없음): 게임 ID는 보통 한 자리로 종류를 나눠서(1xxx 씨앗 · 8xxx 업그레이드 …) 그 자리 숫자마다 색을 정해
// ID 칸 가장자리에 얇은 띠로 칠한다(가로 보기는 왼쪽, 세로 보기는 위). 배경은 그대로라 빨간 오류 · 노란 경고 칸과 겹치지 않는다.
// 어느 자리로 칠할지는 사용자가 1 · 10 · 100 · 1000…으로 적는다(table.colorPlace, 기본 1000 = 천의 자리). 표의 숫자로 짐작하지 않는다.
// 번호는 JSON에 나가는 번호(숫자 접두사까지 합친 것)로 본다. 그 자리까지 안 되는 짧은 번호 · 0 · 숫자가 아닌 ID는 칠하지 않는다.
// 색은 고정 10색(css의 --d0~--d9), 이웃한 자리끼리 계열이 겹치지 않는 순서. 빨강 · 노랑은 오류 · 경고 색이라 뺐다.
// ponytail: 색은 못 바꾼다. 다른 색을 쓰고 싶다는 요청이 오면 숫자마다 색을 고르는 선택기를 ⚙ 옆에 띄운다
// GridView에 섞여 들어가는 역할 묶음이라 메서드 안의 this는 GridView다 (js/table/GridView.js의 mixin)
export class IdColor {
  get colorPlace() { const p = +this.t.colorPlace; return /^10*$/.test(String(p)) ? p : 1000; }

  // 칸의 ID → 색을 정하는 숫자(0~9), 칠하지 않으면 ''
  idDigit(v) {
    if (!/^\d+$/.test(v)) return '';
    const n = +this.t.idKey(v), p = this.colorPlace;
    return n >= p ? String(Math.floor(n / p) % 10) : '';
  }

  // paint가 칸마다 부른다 (값을 고치면 바로 색이 바뀐다)
  paintIdColor(td, v) {
    const d = this.t.digitColor !== false && this.idDigit(v);
    if (d) td.dataset.d = d; else delete td.dataset.d;
  }

  // 값을 고치면 ⚙ 안의 동그라미도 이 표에 있는 숫자 · 없는 숫자를 다시 맞춘다 (paint 끝에서)
  markDigits() {
    const used = new Set(this.t.rows.map(r => this.idDigit(r[0])));
    this.el.querySelectorAll('.idopt .digit').forEach(s => s.classList.toggle('unused', !used.has(s.textContent)));
  }

  // ID ⚙ 안: 색 구분 켜기 + 몇의 자리로 + 숫자가 어느 색인지 보여 주는 동그라미(누를 수 없음, 5개씩 두 줄). 이 표에 없는 숫자는 테두리만
  idColorOpt() {
    const t = this.t, on = t.digitColor !== false, p = this.colorPlace, used = new Set(t.rows.map(r => this.idDigit(r[0])));
    return `<label title="ID의 그 자리 숫자마다 색을 정해 얇은 띠로 보여 줍니다(화면만, JSON에는 영향 없음)">` +
      `<input type="checkbox" class="digitcolor"${on ? ' checked' : ''}> 색 구분 <input class="colorplace" inputmode="numeric" value="${p}"${on ? '' : ' disabled'}>의 자리</label>` +
      (on ? '<div class="digits">' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(d =>
        `<span class="digit${used.has(String(d)) ? '' : ' unused'}" style="--dc:var(--d${d})" title="${p}의 자리가 ${d}인 ID${used.has(String(d)) ? '' : ' (이 표에는 없음)'}">${d}</span>`).join('') + '</div>' : '');
  }
}
