import {esc} from '../../common/util.js';
import {KeySource} from '../../data/KeySource.js';

// Key 열(번역 키 등): ⚙에서 원본 테이블 · 구분 문자 · 합칠 열을 고르면 앞부분(10001011.CornSeed)을 만들고,
// 칸에는 그 앞부분을 이름표로 붙여 뒷부분(Text_En)만 적게 한다(저장은 앞부분 + 구분 문자 + 뒷부분). "키 만들기"는 원본에는 있는데 여기에는 없는 앞부분을 새 줄로 넣는다.
// 원본은 Key 열 하나에 테이블 하나 (여러 테이블의 키를 한 표에 모으는 건 나중에 표 합치기로)
// GridView에 섞여 들어가는 역할 묶음이라 메서드 안의 this는 GridView다 (js/table/GridView.js의 mixin)
export class KeyMaker {
  // 열의 앞부분 목록과 찾기용 Set (다시 그릴 때마다 새로: render에서 keyMemo를 비운다)
  keyBases(ci) {
    const c = this.t.cols[ci];
    if (!c.keySrc) return {list: [], set: new Set()};
    (this.keyMemo ||= {});
    if (!this.keyMemo[ci]) { const list = KeySource.bases(this.app.workbook, c.keySrc); this.keyMemo[ci] = {list, set: new Set(list)}; }
    return this.keyMemo[ci];
  }

  // 칸 값의 앞부분 (없으면 '')
  keyBaseOf(ci, v) {
    const c = this.t.cols[ci];
    return c.keySrc ? KeySource.split(v, this.keyBases(ci).set, c.keySrc.sep) : '';
  }

  // Key 칸: 앞부분 이름표 + 뒷부분 입력칸 (앞부분이 없으면 보통 칸과 같다)
  keyCellHtml(ci, v, attr) {
    const b = v && this.keyBaseOf(ci, v);
    if (!b) return `<td><input ${attr} data-c="${ci}" value="${esc(v)}"></td>`;
    return `<td><div class="idbox keybox"><span class="pre" title="${esc(v)}">${esc(b)}</span><input ${attr} data-c="${ci}" data-kb="${esc(b)}" value="${esc(KeySource.rest(v, b, this.t.cols[ci].keySrc.sep))}" title="${esc(v)}"></div></td>`;
  }

  // 칸에 적은 뒷부분 → 저장할 값 (앞부분까지 통째로 붙여 넣었으면 그대로)
  keyJoin(el) {
    const b = el.dataset.kb, v = el.value;
    return v === b || v.startsWith(b + this.t.cols[el.dataset.c].keySrc.sep) ? v : KeySource.join(b, this.t.cols[el.dataset.c].keySrc.sep, v);
  }

  // 원본에는 있는데 이 열에 아직 없는 앞부분
  keyMissing(ci) {
    const have = new Set(this.t.rows.map(r => this.keyBaseOf(ci, r[ci])).filter(Boolean));
    return this.keyBases(ci).list.filter(b => !have.has(b));
  }

  // Key ⚙ 창: 원본 테이블, 구분 문자, 합칠 열(세로 목록, 넘치면 그 목록만 스크롤), 미리보기, 키 만들기 (N)
  keyOptHtml(c, ci) {
    const s = c.keySrc || {}, o = s.table && this.app.workbook.findByName(s.table);
    const tables = this.app.workbook.tables.filter(x => x !== this.t);
    let h = `<details class="opt keyopt" data-c="${ci}"><summary class="ico${s.table && s.cols?.length ? ' set' : ''}" title="Key 설정 (원본 · 합칠 열)">⚙</summary><div class="pop">` +
      `<label>원본 <select class="keysrc" data-c="${ci}"><option value="">고르기</option>${tables.map(x =>
        `<option${x.name === s.table ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`;
    if (o) {
      h += `<label>구분 문자 <input class="keysep" data-c="${ci}" value="${esc(s.sep ?? '.')}" maxlength="3"></label>` +
        '<div class="keycols">' + o.cols.map(x => `<label><input type="checkbox" class="keycol" data-c="${ci}" value="${esc(x.name)}"${s.cols?.includes(x.name) ? ' checked' : ''}> ${esc(x.name)}</label>`).join('') + '</div>';
      const list = this.keyBases(ci).list, n = this.t.locked ? 0 : this.keyMissing(ci).length;
      if (list.length) h += `<div class="keyprev" title="원본 첫 줄로 만든 앞부분. 칸에는 구분 문자 뒤에 붙일 글자(Text_En 등)만 적습니다">${esc(list[0])}<span class="dim">${esc(s.sep ?? '.')}…</span></div>`;
      if (n) h += `<div class="refload"><button type="button" class="primary" data-keymake="${ci}">키 만들기 (${n})</button></div>`;
    }
    return h + '</div></details>';
  }

  // ⚙ 안의 원본 · 구분 문자 · 열 체크를 바꾸면 다시 그리고 창은 열어 둔다. 처리했으면 true
  onKeyOpt(el, e) {
    if (!el.classList.contains('keysrc') && !el.classList.contains('keysep') && !el.classList.contains('keycol')) return false;
    if (e.type !== 'change') return true;
    const ci = +el.dataset.c, c = this.t.cols[ci], s = c.keySrc ||= {table: '', sep: '.', cols: []};
    if (el.classList.contains('keysrc')) Object.assign(s, {table: el.value, cols: []}); // 원본을 바꾸면 열은 다시 고른다
    else if (el.classList.contains('keysep')) s.sep = el.value || '.';
    else s.cols = [...this.el.querySelectorAll(`.keycol[data-c="${ci}"]:checked`)].map(x => x.value); // 원본 열 순서대로
    this.render();
    this.el.querySelector(`.keyopt[data-c="${ci}"]`).open = true;
    return true;
  }

  // ⚙를 열 때마다 다시 만든다 (그사이 다른 탭의 원본이나 이 표의 칸이 바뀌었을 수 있어서)
  onKeyToggle(e) {
    const d = e.target;
    if (!d.open || !d.classList.contains('keyopt')) return;
    const ci = +d.dataset.c;
    this.keyMemo = null;
    d.querySelector('.pop').outerHTML = new DOMParser().parseFromString(this.keyOptHtml(this.t.cols[ci], ci), 'text/html').querySelector('.pop').outerHTML;
  }

  // 키 만들기: 없는 앞부분마다 새 줄 (맨 아래에, 뒷부분은 비워 둔다)
  makeKeys(ci) {
    const t = this.t, add = this.keyMissing(ci);
    for (const b of add) { const r = t.newRow(); r[ci] = b; t.rows.push(r); }
    this.render();
    this.app.toast(`키 ${add.length}개를 만들었습니다`);
  }
}
