// The admin screen. Customer text is only ever placed with textContent, never as HTML.

const CSS = String.raw`
:root { --ink:#1F1B17; --soft:#6B6259; --line:#DDD6CC; --paper:#F7F5F2; --gold:#8C6A3A; --warn:#A3341F; }
* { box-sizing:border-box; }
body { margin:0; color:var(--ink); background:#fff; font:15px/1.6 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif; word-break:keep-all; overflow-wrap:anywhere; }
button,select,textarea,input { font:inherit; color:inherit; }
button { cursor:pointer; }
:focus-visible { outline:2px solid var(--gold); outline-offset:2px; }
[hidden] { display:none !important; }
header { position:sticky; top:0; z-index:1; background:#fff; border-bottom:1px solid var(--line); }
.bar, main { max-width:960px; margin:0 auto; padding:0 20px; }
.bar { display:flex; align-items:center; gap:4px 24px; flex-wrap:wrap; }
.brand { font-weight:700; padding:16px 0; }
.brand span { color:var(--soft); font-weight:400; }
nav { display:flex; gap:20px; flex:1; }
nav button { background:none; border:0; border-bottom:3px solid transparent; padding:16px 2px 13px; font-weight:700; color:var(--soft); }
nav button[aria-pressed=true] { color:var(--ink); border-color:var(--ink); }
.who { font-size:13px; color:var(--soft); }
main { padding-top:24px; padding-bottom:80px; }
.tools { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:16px; }
.tools button { padding:8px 14px; min-height:44px; background:#fff; border:1px solid var(--line); }
.tools button[aria-pressed=true] { background:var(--ink); border-color:var(--ink); color:#fff; }
#refresh { margin-left:auto; }
#search { flex:1 1 100%; min-height:44px; padding:8px 12px; border:1px solid var(--line); font-size:16px; }
#notice { padding:12px 14px; margin:0 0 16px; background:var(--paper); }
#notice.bad { color:var(--warn); font-weight:700; }
.empty { padding:56px 0; text-align:center; color:var(--soft); }
details { border-top:1px solid var(--line); }
details:last-child { border-bottom:1px solid var(--line); }
summary { list-style:none; cursor:pointer; padding:14px 0; display:grid; grid-template-columns:1fr auto; gap:2px 16px; }
summary::-webkit-details-marker { display:none; }
summary:hover .title { text-decoration:underline; text-underline-offset:4px; }
.title { font-weight:700; }
.right { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
.sub { font-size:13px; color:var(--soft); }
.state { font-size:13px; font-weight:700; text-align:right; }
.state.todo { color:var(--gold); }
.test { display:inline-block; margin-right:8px; padding:0 6px; font-size:12px; border:1px solid var(--gold); color:var(--gold); }
.body { padding:4px 0 24px; display:grid; gap:20px; }
dl { margin:0; display:grid; grid-template-columns:88px 1fr; gap:6px 16px; }
dt { color:var(--soft); } dd { margin:0; white-space:pre-wrap; }
a { color:inherit; text-underline-offset:4px; }
.edit { background:var(--paper); padding:16px; display:grid; gap:12px; }
.edit label { display:grid; gap:6px; font-weight:700; }
.edit select,.edit textarea { font-size:16px; font-weight:400; width:100%; padding:10px 12px; border:1px solid var(--line); background:#fff; border-radius:0; }
.row { display:flex; flex-wrap:wrap; gap:8px; }
.main,.plain,.danger { min-height:44px; padding:8px 18px; font-weight:700; border:1px solid var(--ink); background:#fff; }
.main { background:var(--ink); color:#fff; }
.danger { border-color:var(--warn); color:var(--warn); }
button:disabled { opacity:.5; cursor:default; }
.expired { color:var(--warn); font-weight:700; }
nav button,.bar a { white-space:nowrap; }
@media (max-width:560px) { .who,.brand span { display:none; } .bar { gap:4px; } nav { gap:0; } nav button { padding-left:7px; padding-right:7px; } dl { grid-template-columns:72px 1fr; } }
`;

const JS = String.raw`
const $ = id => document.getElementById(id);
const STAGES = { new:'새 주문', photos:'사진 받음', making:'제작 중', delivered:'전달 완료', refunded:'환불함' };
const PAYMENT = { paid:'결제 완료', waiting_deposit:'입금 대기', failed:'결제 실패', pending:'결제 안 함' };
const FILTERS = {
  orders: [
    ['할 일', o => isPaid(o) && !isClosed(o)],
    ['끝난 주문', o => isPaid(o) && isClosed(o)],
    ['결제 안 됨', o => !isPaid(o)]
  ],
  originals: [['확인할 주문', r => !r.confirmed_at], ['확인한 주문', r => r.confirmed_at]],
  inquiries: [['답변 전', q => q.status !== 'done'], ['답변 완료', q => q.status === 'done']],
  invitations: [['링크 닫힘', v => v.link === 'closed'], ['링크 열림', v => v.link !== 'closed']]
};
const EMPTY = {
  orders: ['처리할 주문이 없습니다.', '끝난 주문이 없습니다.', '결제하지 않은 주문이 없습니다.'],
  originals: ['확인할 원본이 없습니다.', '확인한 원본이 없습니다.'],
  inquiries: ['답변할 문의가 없습니다.', '답변한 문의가 없습니다.'],
  invitations: ['링크가 닫힌 청첩장이 없습니다.', '링크가 열린 청첩장이 없습니다.']
};
const isPaid = o => o.status === 'paid' || o.status === 'waiting_deposit';
const isClosed = o => o.stage === 'delivered' || o.stage === 'refunded';
const LINKS = {
  closed: ['닫힘', '아직 결제하지 않아 하객이 링크를 열 수 없습니다.'],
  paid: ['결제함', '모바일 청첩장을 결제하셨습니다.'],
  opened: ['직접 열어 줌', '이 페이지에서 직접 열어 준 링크입니다.'],
  early: ['열림', '온라인 결제를 열기 전에 저장한 청첩장이라 계속 열려 있습니다.']
};
let data = { orders:[], originals:[], inquiries:[], invitations:[] }, tab = 'orders', filter = 0;

function el(tag, props, ...kids) {
  const node = Object.assign(document.createElement(tag), props || {});
  node.append(...kids.filter(k => k !== null && k !== undefined && k !== ''));
  return node;
}
const when = iso => iso ? new Date(iso).toLocaleString('ko-KR', { timeZone:'Asia/Seoul', year:'numeric', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false }) : '';
const won = n => Number(n).toLocaleString('ko-KR') + '원';
const facts = rows => el('dl', null, ...rows.filter(r => r[1]).flatMap(([k, v]) => [el('dt', { textContent:k }), el('dd', null, v)]));

function contact(text) {
  if (/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(text)) return el('a', { href:'mailto:' + encodeURIComponent(text).replace('%40', '@'), textContent:text });
  const digits = text.replace(/[\s-]/g, '');
  return /^\+?\d{8,13}$/.test(digits) ? el('a', { href:'tel:' + digits, textContent:text }) : text;
}

function notice(text, bad) {
  $('notice').textContent = text || '';
  $('notice').hidden = !text;
  $('notice').className = bad ? 'bad' : '';
}

async function load() {
  $('refresh').disabled = true;
  try {
    const res = await fetch('/api/list');
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
    notice('');
    render();
  } catch (e) {
    notice('목록을 불러오지 못했습니다. 새로고침해서 다시 로그인해 주세요.', true);
  }
  $('refresh').disabled = false;
}

// Sends a change, then updates the item on screen only after the server accepted it.
async function send(path, body, button, done) {
  button.disabled = true;
  let status = 0;
  try {
    status = (await fetch(path, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) })).status;
  } catch (e) {}
  button.disabled = false;
  if (status === 200) return done();
  notice(status === 404 ? '이미 삭제된 항목입니다. 새로고침해 주세요.' : '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', true);
  window.scrollTo({ top:0 });
}

function orderRow(o) {
  const paid = isPaid(o);
  const state = !paid || o.status === 'waiting_deposit' ? PAYMENT[o.status] : STAGES[o.stage];
  const stage = el('select', null, ...Object.entries(STAGES).map(([v, t]) => el('option', { value:v, textContent:t, selected:v === o.stage })));
  const memo = el('textarea', { rows:3, maxLength:2000, value:o.memo || '' });
  const save = el('button', { type:'button', className:'main', textContent:'저장' });
  save.onclick = () => send('/api/orders/' + o.id + '/update', { stage:stage.value, memo:memo.value }, save, () => {
    o.stage = stage.value; o.memo = memo.value.trim();
    render(o.id);
    notice(o.name + ' 님 주문을 저장했습니다.');
  });
  const items = el('span', null, ...o.items.flatMap((l, i) => [i ? '\n' : '', l.title + ' ' + won(l.price), l.detail ? el('span', { className:'sub', textContent:'\n' + l.detail }) : '']));
  return row(o.id, [
    el('span', { className:'title' }, o.is_test ? el('span', { className:'test', textContent:'테스트' }) : null, o.name + ' · ' + o.order_name),
    el('span', { className:'right title', textContent:won(o.amount) }),
    el('span', { className:'sub', textContent:'예식 ' + o.wedding_date + ' · 주문 ' + when(o.created_at) }),
    el('span', { className:'state' + (paid && !isClosed(o) ? ' todo' : ''), textContent:state })
  ], [
    facts([
      ['휴대폰', contact(o.phone)], ['이메일', contact(o.email)], ['주소', o.address], ['요청사항', o.note], ['상품', items],
      ['결제', [PAYMENT[o.status] || o.status, o.method, when(o.paid_at), o.fail_code].filter(Boolean).join(' · ')],
      ['영수증', /^https:\/\//.test(o.receipt_url || '') ? el('a', { href:o.receipt_url, target:'_blank', rel:'noopener', textContent:'열기' }) : ''],
      ['주문번호', o.id]
    ]),
    paid ? el('div', { className:'edit' }, el('label', null, '진행 상태', stage), el('label', null, '메모 (고객에게 보이지 않음)', memo),
      el('p', { className:'sub', style:'margin:0', textContent:'"환불함"은 표시만 바뀝니다. 실제 환불은 토스페이먼츠에서 먼저 해 주세요.' }), el('div', { className:'row' }, save)) : null
  ]);
}

function inquiryRow(q) {
  const done = q.status === 'done';
  const mark = el('button', { type:'button', className:done ? 'plain' : 'main', textContent:done ? '답변 전으로 되돌리기' : '답변 완료로 표시' });
  mark.onclick = () => send('/api/inquiries/' + q.id + '/update', { status:done ? 'new' : 'done' }, mark, () => {
    q.status = done ? 'new' : 'done';
    render();
    notice(q.name + ' 님 문의를 ' + (done ? '답변 전으로' : '답변 완료로') + ' 옮겼습니다.');
  });
  const remove = el('button', { type:'button', className:'danger', textContent:'삭제' });
  remove.onclick = () => {
    if (!confirm(q.name + ' 님의 문의를 삭제할까요?\n되돌릴 수 없습니다.')) return;
    send('/api/inquiries/' + q.id + '/delete', {}, remove, () => {
      data.inquiries = data.inquiries.filter(x => x !== q);
      render();
      notice(q.name + ' 님의 문의를 삭제했습니다.');
    });
  };
  return row('q' + q.id, [
    el('span', { className:'title', textContent:q.name + ' · ' + q.topic }),
    el('span', { className:'state' + (done ? '' : ' todo'), textContent:done ? '답변 완료' : '답변 전' }),
    el('span', { className:'sub', textContent:when(q.created_at) })
  ], [
    q.expired ? el('p', { className:'expired', style:'margin:0', textContent:'보관 기간 3년이 지났습니다. 개인정보처리방침에 따라 삭제해 주세요.' }) : null,
    facts([['연락처', contact(q.contact)], ['내용', q.message]]),
    el('div', { className:'row' }, mark, remove)
  ]);
}

const size = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'GB' : Math.max(1, Math.round(n / 1e6)) + 'MB';
function originalRow(r) {
  const done = Boolean(r.confirmed_at);
  const mark = el('button', { type:'button', className:done ? 'plain' : 'main', textContent:done ? '확인 취소' : '주문 확인으로 표시' });
  mark.onclick = () => send('/api/originals/' + r.id + '/update', { confirmed:!done }, mark, async () => {
    await load();
    notice(r.name + ' 님 원본을 ' + (done ? '확인 전으로' : '확인한 주문으로') + ' 옮겼습니다.');
  });
  const remove = el('button', { type:'button', className:'danger', textContent:'원본 삭제' });
  remove.onclick = () => {
    if (!confirm(r.name + ' 님의 사진과 영상 원본을 삭제할까요?\n되돌릴 수 없습니다.')) return;
    send('/api/originals/' + r.id + '/delete', {}, remove, () => {
      data.originals = data.originals.filter(x => x !== r);
      render();
      notice(r.name + ' 님의 원본을 삭제했습니다.');
    });
  };
  return row('r' + r.id, [
    el('span', { className:'title', textContent:r.name }),
    el('span', { className:'state' + (done ? '' : ' todo'), textContent:done ? '확인함' : '확인 전' }),
    el('span', { className:'sub', textContent:'예식 ' + r.wedding_date + ' · 보냄 ' + when(r.sent_at) })
  ], [
    facts([['연락처', contact(r.contact)], ['영상', r.theme + " '" + r.title + "'"], ['예식', [r.wedding_date, r.time, r.venue].filter(Boolean).join(' ')],
      ['원본', r.count + '개, ' + size(r.bytes)], ['삭제 예정', r.delete_on + (done ? ' (예식 90일 뒤)' : '')]]),
    done ? null : el('p', { className:'sub', style:'margin:0', textContent:'주문을 확인하지 않으면 위 날짜에 자동으로 지워집니다. 확인하면 예식 90일 뒤까지 보관합니다.' }),
    el('div', { className:'row' }, el('a', { className:'main', style:'text-decoration:none;display:inline-flex;align-items:center', href:'/api/originals/' + r.id + '/zip', textContent:'원본 내려받기 (ZIP)' }), mark, remove),
    el('p', { className:'sub', style:'margin:0', textContent:'압축을 풀면 나오는 폴더를 ' + r.theme + ' 영상 제작 도구에 그대로 넣으면 됩니다.' })
  ]);
}

function invitationRow(v) {
  const name = v.name || '이름 없음', opened = v.link === 'opened';
  const button = el('button', { type:'button', className:opened ? 'plain' : 'main', textContent:opened ? '직접 열어 준 것 취소' : '링크 열어 주기' });
  button.onclick = () => {
    if (opened && !confirm(name + ' 님의 링크를 직접 열어 준 것을 취소할까요?\n결제하지 않으셨다면 하객이 더 이상 볼 수 없습니다.')) return;
    send('/api/invitations/' + v.id + '/update', { open:!opened }, button, async () => {
      await load();
      notice(name + (opened ? ' 님의 링크를 직접 열어 준 것을 취소했습니다.' : ' 님의 청첩장 링크를 열었습니다.'));
    });
  };
  return row('v' + v.id, [
    el('span', { className:'title', textContent:name }),
    el('span', { className:'state' + (v.link === 'closed' ? ' todo' : ''), textContent:LINKS[v.link][0] }),
    el('span', { className:'sub', textContent:'pledio.studio/i/' + v.slug + ' · ' + when(v.created_at) })
  ], [
    el('p', { style:'margin:0', textContent:LINKS[v.link][1] }),
    v.link === 'closed' ? el('p', { className:'sub', style:'margin:0', textContent:'PREMIUM 고객처럼 사이트 밖에서 결제하신 분의 링크를 열어 주실 때 사용합니다.' }) : null,
    v.link === 'closed' || opened ? el('div', { className:'row' }, button) : null
  ]);
}

function row(id, head, body) {
  return el('details', { id:'row-' + id }, el('summary', null, ...head), el('div', { className:'body' }, ...body));
}

function render(keepOpen) {
  const count = (t, i) => data[t].filter(FILTERS[t][i][1]).length;
  for (const b of document.querySelectorAll('nav button')) {
    const n = count(b.dataset.tab, 0);
    b.textContent = b.dataset.label + (n ? ' ' + n : '');
    b.setAttribute('aria-pressed', b.dataset.tab === tab);
  }
  $('filters').replaceChildren(...FILTERS[tab].map(([label], i) => {
    const b = el('button', { type:'button', textContent:label + ' ' + count(tab, i), onclick:() => { filter = i; notice(''); render(); } });
    b.setAttribute('aria-pressed', i === filter);
    return b;
  }));
  const word = $('search').value.trim().toLowerCase(), bare = word.replace(/[\s-]/g, '');
  // A search looks through every filter of the tab, so nobody is missed.
  const shown = data[tab].filter(x => word
    ? [x.name, x.phone, x.email, x.contact, x.id, x.slug].some(v => { const s = String(v || '').toLowerCase(); return s.includes(word) || (bare && s.replace(/[\s-]/g, '').includes(bare)); })
    : FILTERS[tab][filter][1](x));
  const empty = word ? '찾는 결과가 없습니다.' : EMPTY[tab][filter];
  $('list').replaceChildren(...(shown.length ? shown.map({ orders:orderRow, originals:originalRow, inquiries:inquiryRow, invitations:invitationRow }[tab]) : [el('p', { className:'empty', textContent:empty })]));
  $('more').hidden = data[tab].length < data.limit;
  if (keepOpen) { const open = $('row-' + keepOpen); if (open) open.open = true; }
}

for (const b of document.querySelectorAll('nav button')) b.onclick = () => { tab = b.dataset.tab; filter = 0; $('search').value = ''; notice(''); render(); };
$('search').oninput = () => render();
$('refresh').onclick = load;
load();
`;

const escapeHtml = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function page(email) {
  const nonce = crypto.randomUUID();
  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>pledio 관리자</title>
<style nonce="${nonce}">${CSS}</style>
</head>
<body>
<header><div class="bar">
  <div class="brand">pledio <span>관리자</span></div>
  <nav><button type="button" data-tab="orders" data-label="주문">주문</button><button type="button" data-tab="originals" data-label="원본">원본</button><button type="button" data-tab="inquiries" data-label="문의">문의</button><button type="button" data-tab="invitations" data-label="청첩장">청첩장</button></nav>
  <span class="who">${escapeHtml(email)}</span>
  <a class="who" style="display:inline" href="/cdn-cgi/access/logout">로그아웃</a>
</div></header>
<main>
  <p id="notice" role="status" hidden></p>
  <div class="tools">
    <input id="search" type="search" placeholder="이름, 연락처, 주문번호, 청첩장 주소로 찾기" aria-label="이름, 연락처, 주문번호, 청첩장 주소로 찾기">
    <span id="filters" class="row"></span>
    <button type="button" id="refresh">새로고침</button>
  </div>
  <div id="list"><p class="empty">불러오고 있습니다.</p></div>
  <p id="more" class="sub" hidden>최근 300건만 보여드립니다.</p>
</main>
<script nonce="${nonce}">${JS}</script>
</body>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
