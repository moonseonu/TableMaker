import {mixin, ask} from '../common/util.js';
import {Table} from '../data/Table.js';
import {RangeSelect} from './grid/RangeSelect.js';
import {ColumnMove} from './grid/ColumnMove.js';
import {CellKeys} from './grid/CellKeys.js';
import {GridHtml} from './grid/GridHtml.js';
import {VirtualRows} from './grid/VirtualRows.js';
import {EnumHint} from './grid/EnumHint.js';
import {WarnMenu} from './grid/WarnMenu.js';
import {GridPaste} from './grid/GridPaste.js';
import {ColumnWidth} from './grid/ColumnWidth.js';
import {CrossHair} from './grid/CrossHair.js';
import {IdColor} from './grid/IdColor.js';
import {ColumnTranslate} from './grid/ColumnTranslate.js';
import {TouchScroll} from './TouchScroll.js';
import {RefImport} from './grid/RefImport.js';
import {FillSeries} from './grid/FillSeries.js';
import {KeyMaker} from './grid/KeyMaker.js';

// 테이블 작성 영역: 표 그리기, 칸 입력·검사 표시, 정렬, 맨 오른쪽 빈 열과 맨 아래 빈 행, 칸에 붙여넣기
// 역할이 많아 js/table/grid/ 의 역할 묶음(범위 선택, 열 옮기기, 칸 상태·키, HTML, 보이는 행, Enum, 경고 메뉴, 붙여넣기, 열 너비, 고른 칸의 행·열 표시)으로 나누고 여기서 합친다
export class GridView {
  constructor(el, app) {
    this.el = el;
    this.app = app;
    this.rendering = false;
    this.rowH = 31; // 데이터 행 높이. 처음 그린 뒤 실제 높이로 맞춘다
    el.parentElement.addEventListener('scroll', () => this.onScroll(), {passive: true});
    window.addEventListener('resize', () => { this.padRight(); this.onScroll(); });
    for (const ev of ['input', 'change', 'compositionend']) el.addEventListener(ev, e => this.onEdit(e));
    el.addEventListener('focusout', e => this.onFocusOut(e));
    el.addEventListener('toggle', e => { this.onToggle(e); this.onTranslateToggle(e); this.onRefToggle(e); this.onKeyToggle(e); this.placePop(e.target); }, true); // toggle은 버블링이 안 돼서 capture로
    el.addEventListener('focusin', e => this.onFocusIn(e));
    el.addEventListener('dblclick', e => this.onDblClick(e));
    el.addEventListener('click', e => this.onClick(e));
    el.addEventListener('contextmenu', e => this.onFillMenu(e) || this.onContextMenu(e)); // 범위 안이면 채우기 메뉴, 아니면 경고 칸 메뉴
    el.addEventListener('keydown', e => this.onKey(e));
    document.addEventListener('keydown', e => this.onSelectAllKey(e)); // Ctrl+A: 표 전체 고르기 (RangeSelect)
    // 열 너비 손잡이는 열 고르기 · 순서 바꾸기 · 이름 고치기보다 먼저 받는다 (capture)
    el.addEventListener('mousedown', e => this.onGripDown(e), true);
    el.addEventListener('dblclick', e => this.onGripDbl(e), true);
    el.addEventListener('mousedown', e => this.onMouseDown(e));
    el.addEventListener('mouseover', e => { this.onMouseOver(e); this.onCellHover(e); });
    el.addEventListener('focusout', () => setTimeout(() => this.markCross())); // 표 밖으로 나가면 행 · 열 표시를 지운다
    document.addEventListener('mouseup', () => this.onMouseUp());
    document.addEventListener('mousemove', e => this.onMouseMove(e));
    // 표 바깥(도구줄 · 탭 · 창)을 눌러도 범위는 그대로 둔다: 다른 칸을 누르거나 옮길 때 · Esc로만 풀린다 (RangeSelect.restoreSel)
    this.hint = document.body.appendChild(document.createElement('div')); // Enum 자동 완성으로 칸 뒤에 흐리게 보이는 나머지 글자
    this.hint.className = 'hint';
    document.addEventListener('copy', e => this.onCopy(e));
    new TouchScroll(el.parentElement); // 손가락으로 끌 때 한 방향으로만 (대각선 금지)
  }

  get t() { return this.app.table; }

  // ---------- 그리기 ----------

  render() {
    const t = this.t, box = this.el.parentElement;
    // 스크롤은 사용자가 휠 · 끌기로 옮길 때만: 다시 그려도 보던 자리 그대로, 탭을 바꾸면 그 테이블에서 보던 자리로
    if (this.lastT) (this.scrolls ||= new WeakMap()).set(this.lastT, {top: box.scrollTop, left: box.scrollLeft});
    const pos = this.lastT === t ? {top: box.scrollTop, left: box.scrollLeft} : this.scrolls?.get(t) || {top: 0, left: 0};
    this.lastT = t;
    this.keyMemo = null; // Key 열 앞부분은 다시 만든다 (KeyMaker)
    this.hideHint();
    // 포커스된 칸이 지워질 때 크롬이 change를 늦게 보내는데, 그땐 정렬로 행 번호가 바뀐 뒤다. 먼저 내보낸다
    this.rendering = true;
    if (this.el.contains(document.activeElement) || document.activeElement === this.el) document.activeElement.blur();
    this.rendering = false;
    this.cursor = null;
    this.restoreSel(); // 이 테이블에서 고르던 범위(점선으로 늘린 줄 포함)를 되살린다. 탭을 바꿨다 와도 그대로
    this.fillK = 0; // 늘려 보이던 점선 줄도 다시 그리면 없어진다 (FillSeries)
    this.app.workbook.syncRef(t);
    // 모서리 칸: 행/열 바꿔 보기. 바꾼 상태면 파랗게 눌린 상태
    // 모서리 칸: ⇄ 행/열 바꾸기와 타입 줄 접기를 나란히. 이름 줄 쪽 칸이라 타입 줄을 접고 펴도 버튼 자리가 그대로다
    // (누른 자리를 다시 누르면 되돌아가게)
    const corner = `<th class="num corner"><div class="cornerbtns"><button class="ico cbtn flip${t.flip ? ' on' : ''}" id="flipView" title="${t.flip
      ? '행/열을 원래대로 (가로로 보기)' : '행/열 바꿔 보기 (열이 많은 테이블을 세로로)'}">⇄</button><button class="ico cbtn" id="typeToggle"></button></div></th>`;
    const ghostColHead = '<div class="col"><input class="cname" data-ghost placeholder="+ 새 열"></div>';
    this.el.classList.toggle('flip', !!t.flip);
    this.el.classList.toggle('locked', !!t.locked); // 잠근 테이블: 빈 줄 · 빈 열 · 삭제 ✕ · 🔗 를 숨긴다 (CSS)
    this.win = t.flip ? null : {first: 0, last: -1}; // 아직 그린 행 없음. 아래 fillRows가 보이는 행을 그린다
    this.el.innerHTML = t.flip ? this.flippedHtml(corner, ghostColHead) : this.normalHtml(corner, ghostColHead);
    if (!t.flip) this.fitColumns(); // 아래쪽 긴 값 때문에 스크롤할 때 열이 넓어지지 않게 미리
    this.showTypes(!this.typesHidden);
    this.padRight();
    if (t.locked) this.lockHeads();
    this.setPads();
    box.scrollTop = pos.top; // 표를 새로 넣는 동안 높이가 잠깐 줄어 맨 위로 튀던 것을 되돌린다 (보이는 행은 이 자리 기준으로 그린다)
    box.scrollLeft = pos.left;
    this.fillRows();
    this.update();
  }

  // 표 끝 여백: 오른쪽은 표 영역 폭의 1/3, 아래는 높이의 1/2. 끝까지 넘기면 마지막 열은 가운데쯤, 마지막 줄은 한가운데 와서
  // 그 뒤로 빈자리가 남는다(아래로 끌어 줄을 늘릴 때 가장자리에 바로 닿지 않게, FillSeries).
  // 표가 그보다 작으면 넘길 것이 없어 그대로다. 세로 보기(⇄)는 두지 않는다
  padRight() {
    const box = this.el.parentElement, flip = this.t.flip;
    this.el.style.marginRight = flip ? '' : Math.round(box.clientWidth / 3) + 'px';
    this.el.style.marginBottom = flip ? '' : Math.round(box.clientHeight / 2) + 'px';
  }

  // 표 머리의 ⚙ · 문A 창: 오른쪽으로 펼치면 표 영역 밖으로 잘릴 때는 아이콘 기준 왼쪽으로 펼친다
  placePop(d) {
    const pop = d.open && d.classList?.contains('opt') && d.querySelector('.pop');
    if (!pop) return;
    pop.classList.remove('left');
    if (pop.getBoundingClientRect().right > this.el.parentElement.getBoundingClientRect().right - 4) pop.classList.add('left');
  }

  // 잠근 테이블: 머리 칸(이름 · 타입 · ID 설정)은 보기만. 데이터 칸은 고를 때 읽기 전용이 된다(CellKeys.locked)
  lockHeads() {
    this.el.querySelectorAll('.cname, .prefix').forEach(x => x.readOnly = true);
    this.el.querySelectorAll('select, .pout, .refon, .refpick').forEach(x => x.disabled = true);
  }

  // 검사 결과만 칸에 칠하고 나머지(상태 줄·미리보기·저장)는 App에 알린다. 구조가 그대로일 때는 다시 그리지 않는다
  update() {
    const t = this.t, badCols = t.badColumns();
    this.stickHeads(); // 이름을 고치면 이름 열 너비가 바뀐다
    let errors = 0, warns = 0;
    t.cols.forEach((c, i) => {
      this.el.querySelector(`th[data-c="${i}"]`).classList.toggle('bad', badCols.has(i));
      errors += badCols.has(i);
    });
    const ctx = this.checkCtx();
    // 오류 수는 그려지지 않은 행까지 모두 센다
    t.rows.forEach((row, r) => row.forEach((v, c) => {
      const {bad, warn} = t.checkCell(r, c, ctx);
      errors += !!bad;
      warns += !!warn;
    }));
    this.el.querySelectorAll('details.enumopt[open]').forEach(d => this.fillEnum(d));
    this.paint(ctx);
    this.app.changed({errors, warns});
  }

  checkCtx() { return this.app.workbook.checkCtx(this.t); }

  // 그려진 칸에 검사 결과를 칠한다
  paint(ctx = this.checkCtx()) {
    this.el.querySelectorAll('td input[data-r]').forEach(el => {
      const {bad, warn, hushed} = this.t.checkCell(+el.dataset.r, +el.dataset.c, ctx);
      el.closest('td').classList.toggle('bad', !!bad);
      el.closest('td').classList.toggle('warn', !!warn);
      el.closest('td').classList.toggle('hushed', !!hushed);
      el.title = bad || warn || (hushed ? `경고 숨김 · ${hushed}` : '');
      if (el.dataset.c === '0' && this.t.hasId) this.paintIdColor(el.closest('td'), this.t.rows[+el.dataset.r][0]); // ID 색 띠 (IdColor)
    });
    this.markDigits();
  }

  // ---------- 입력 ----------

  onEdit(e) {
    const t = this.t, el = e.target, c = +el.dataset.c;
    // 잠근 테이블: 체크박스(Space 등)로 바뀐 값은 되돌린다. 보기 설정(ID 색 구분)만 바꿀 수 있다
    if (t.locked && !el.classList.contains('digitcolor') && !el.classList.contains('colorplace')) { if (el.type === 'checkbox') this.render(); return; }
    if (el.hasAttribute('data-ghost')) {
      if (e.isComposing || e.type === 'change' || !el.value) return; // 한글 조합 중에 다시 그리면 글자가 깨진다
      const nc = t.cols.length, header = el.classList.contains('cname');
      t.addCol(header ? el.value.trim() : '');
      // 값부터 적으면 이름은 col1 같은 임시 이름. 이름부터 적든 값부터 적든, 타입은 처음 값을 적고 칸을 떠날 때
      // 그 값을 보고 정한다(autoType, onFocusOut). 드롭다운에서 직접 고르면 그 뒤로는 정하지 않는다
      t.cols[nc].autoType = true;
      if (!header) t.rows[+el.dataset.gr][nc] = el.value;
      this.render();
      this.focusEnd(header ? this.at(-1, nc) : this.at(+el.dataset.gr, nc));
      return;
    }
    if (el.hasAttribute('data-ghostrow')) {
      // 글자: 적는 동안은 빈 줄 칸에 그대로 두고, 칸을 떠날 때(Enter · Tab · 화살표 · 클릭) 행으로 만든다 (commitGhost).
      // 적는 중에 다시 그리면 한글 입력기가 다음 글자를 옛 칸에 조합하다 잃어서, 두 번째 글자가 사라졌다
      if (el.type !== 'checkbox') {
        if (e.type === 'change') return;
        el.dataset.typed = el.value ? '1' : '';
        if (e.type === 'input' && !e.isComposing) this.suggest(el, e);
        return;
      }
      if (e.type !== 'change') return; // 체크박스는 change로만 (한 번 클릭에 input도 와서 행이 두 개 생기지 않게)
      el.value = 'true';
      const row = this.commitGhost(el);
      this.render();
      this.at(t.rows.indexOf(row), c)?.focus();
      return;
    }
    if (el.classList.contains('pout')) { t.prefixOut = el.checked; this.update(); return; }
    if (this.onKeyOpt(el, e)) return; // Key ⚙ (KeyMaker)
    if (el.classList.contains('digitcolor') || el.classList.contains('colorplace')) { // ID ⚙: 색 구분 켜기 · 끄기, 몇의 자리로 (IdColor)
      if (e.type !== 'change') return;
      if (el.classList.contains('colorplace')) { if (/^10*$/.test(el.value.trim()) && el.value.trim().length <= 10) t.colorPlace = +el.value.trim(); } // 1 · 10 · 100…이 아니면 그대로 (다시 그리면 원래 값)
      else t.digitColor = el.checked;
      this.render();
      this.el.querySelector('.idopt').open = true; // 설정 창은 열어 둔 채로
      return;
    }
    if (el.classList.contains('refon') || el.classList.contains('refpick')) {
      if (e.type !== 'change') return;
      // 켜면 ID가 겹치는 테이블들을 골라 둔다(체크로 바꿀 수 있다). 대상 체크는 후보 순서대로 모은다
      if (el.classList.contains('refon')) t.refs = el.checked ? this.app.workbook.bestRefs(t) : [];
      else t.refs = [...this.el.querySelectorAll('.refpick:checked')].map(x => x.value);
      this.render();
      this.el.querySelector('.idopt').open = true; // 설정 창은 열어 둔 채로
      return;
    }
    if (el.classList.contains('prefix')) {
      const num = v => /^\d+$/.test(v), was = num(t.prefix);
      t.prefix = el.value.trim();
      if (was !== num(t.prefix)) { t.prefixOut = num(t.prefix); this.el.querySelector('.pout').checked = t.prefixOut; } // 숫자 접두사로 바꾸면 JSON에 포함을 켜고, 글자로 바꾸면 끈다
      // 다 적고 나면(change) 다시 그린다 (적는 동안은 이름표만 바꿔서 커서가 안 튄다)
      if (e.type === 'change') { this.render(); this.el.querySelector('.idopt').open = true; return; }
      this.el.querySelectorAll('.pre').forEach(p => p.textContent = t.prefix);
      this.el.querySelector('.idopt summary').classList.toggle('set', !!(t.prefix || t.refs.length));
      this.update();
      return;
    }
    if (el.classList.contains('cname')) {
      t.cols[c].name = el.value.trim();
      // 참조 중이면 이름이 바뀐 열의 연결(같은 이름 열 가져오기)을 칸을 떠날 때 다시 따진다
      if (e.type === 'change' && t.refs.length) this.render(); else this.update();
      return;
    }
    if (el.tagName === 'SELECT') {
      delete t.cols[c].autoType; // 사용자가 고른 타입을 우선한다
      if (el.value === 'id') t.makeId(c); else t.setType(c, el.value);
      this.render();
      return;
    }
    if (el.dataset.r == null) return;
    t.rows[+el.dataset.r][c] = el.type === 'checkbox' ? String(el.checked) : el.dataset.kb != null ? this.keyJoin(el) : el.value; // Key 칸은 앞부분 + 적은 뒷부분
    // 한 칸에 이어서 친 글자는 되돌리기 한 번에 묶는다
    if (el.type !== 'checkbox') this.app.group = `cell:${this.app.workbook.cur}:${el.dataset.r}:${c}`;
    this.update();
    if (e.type !== 'change') this.suggest(el, e);
  }

  // 칸을 떠날 때: 자동 완성 받기, 새 열 타입 정하기, 참조 중이면 가져온 열을 새 ID로, 빈 줄에 적은 것은 행으로
  // (값을 바꿨는지와 상관없이: 빈 행에서 한 번에 붙여넣으면 change가 안 온다)
  onFocusOut(e) {
    const el = e.target, t = this.t;
    if (this.rendering) return;
    const col = el.dataset.r != null && t.cols[el.dataset.c];
    if (this.hintFor && this.hintFor.el === el) { // 자동 완성 받기
      this.setValue(el, this.hintFor.value);
      this.hideHint();
    }
    if (col && col.autoType && el.value !== '') { // 새로 만든 열: 처음 값을 적고 칸을 떠날 때 적힌 값으로 타입을 정한다
      const ty = Table.guessType(t.rows.map(r => r[el.dataset.c]));
      t.setType(+el.dataset.c, ty);
      if (ty === 'bool') t.rows.forEach(r => r[el.dataset.c] = r[el.dataset.c].toLowerCase()); // TRUE → true (체크박스가 되게)
      delete col.autoType;
      return this.resortKeepFocus();
    }
    // Bool 열에서 글자로 보이던 칸을 비우거나 true/false로 고치면, 칸을 떠날 때 체크박스로 바꿔 그린다
    if (col && col.type === 'bool' && el.type !== 'checkbox' && /^(true|false|)$/i.test(el.value)) {
      t.rows[+el.dataset.r][el.dataset.c] = el.value.toLowerCase();
      return this.resortKeepFocus();
    }
    if (col && col.id && t.refs.length) this.resortKeepFocus(); // 참조 중이면 가져온 열을 새 ID로 다시 채운다
    // 빈 줄: 적은 것이 있으면 행으로 만들고 누른 곳으로 커서를 그대로. 미리 채운 번호만 있으면(받지 않고 떠남) 지운다
    if (el.hasAttribute('data-ghostrow') && el.type !== 'checkbox') {
      if (el.dataset.typed === '1' && el.value !== '') { this.commitGhost(el); return this.resortKeepFocus(); }
      el.value = '';
    }
  }

  // 더블클릭: 이름 칸은 고치기, 글자 칸은 칸 어디를 눌러도(글자 오른쪽 빈 곳 · ID 접두사 쪽도) 수정 시작.
  // 이미 고치는 중이면 브라우저 기본(단어 고르기) 그대로
  onDblClick(e) {
    if (e.target.classList.contains('cname')) return this.focusEl(e.target);
    const cell = this.cellOf(e.target) || e.target; // 맨 아래 빈 줄 · 빈 열 칸은 cellOf에 안 잡혀 그 칸 그대로
    if (!this.isCellText(cell) || (cell.dataset.mode && cell.dataset.mode !== 'select')) return;
    if (cell !== document.activeElement) cell.focus();
    this.setMode(cell, 'edit');
  }

  onClick(e) {
    const b = e.target.closest('button'), t = this.t;
    if (!b) return;
    if (t.locked && (b.dataset.link || b.dataset.sort || b.dataset.delcol || b.dataset.delrow)) return; // 잠근 테이블
    if (b.id === 'flipView') { t.flip = !t.flip; this.render(); }
    else if (b.id === 'typeToggle') { this.showTypes(this.typesHidden); this.stickHeads(); }
    else if (b.dataset.link) { const c = t.cols[+b.dataset.link]; c.unlink = !c.unlink; this.render(); }
    else if (b.dataset.sort) { b.closest('details').open = false; t.sortRows(+b.dataset.sort); this.render(); } // ID 정렬 창의 오름 · 내림: 누를 때 한 번만
    else if (b.hasAttribute('data-refload')) this.importRefIds(); // ID ⚙ → ID 불러오기 (RefImport)
    else if (b.dataset.keymake) this.makeKeys(+b.dataset.keymake); // Key ⚙ → 키 만들기 (KeyMaker)
    else if (b.dataset.delcol) {
      const c = t.cols[+b.dataset.delcol], i = +b.dataset.delcol, filled = t.rows.filter(r => r[i] !== '').length;
      ask(`'${c.name || '(이름 없음)'}' 열을 삭제할까요?`, `값이 있는 칸 ${filled}개 · 지운 뒤에도 Ctrl+Z로 되돌릴 수 있습니다`, '삭제').then(ok => {
        if (!ok || t !== this.t) return;
        t.deleteCol(t.cols.indexOf(c));
        this.render();
      });
    } else if (b.dataset.delrow) { t.deleteRow(+b.dataset.delrow); this.render(); }
  }
}

mixin(GridView, RangeSelect, ColumnMove, CellKeys, GridHtml, VirtualRows, EnumHint, WarnMenu, GridPaste, ColumnWidth, CrossHair, IdColor, ColumnTranslate, RefImport, FillSeries, KeyMaker);
