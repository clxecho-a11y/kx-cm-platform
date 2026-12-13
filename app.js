/* 頻道經理每日工作平台：靜態頁面。資料由 Mac mini 匯出程式產生；不使用任何外部函式庫。 */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const TABS = ['overview', 'topics', 'packaging', 'weekly', 'membership', 'sms'];
  const LEGACY = { today: 'topics', channel: 'packaging', members: 'membership' };
  const S = { tab: 'overview', ch: '', ep: '', pf: 'todo' };
  let D = null;
  let focusAfterRender = false;
  let lastTrigger = null;
  let uid = 0;
  let lastAlerts = null;

  /* ---------- 日期與數字（全部以美東時間字串計算） ---------- */
  const hm = (t) => (t ? t.slice(11, 16) : '');
  const md = (t) => (t ? `${+t.slice(5, 7)}/${+t.slice(8, 10)}` : '');
  const mdhm = (t) => (t ? `${md(t)} ${hm(t)}` : '');
  const WD = ['日', '一', '二', '三', '四', '五', '六'];
  const wd = (d) => `週${WD[new Date(d + 'T12:00:00Z').getUTCDay()]}`;
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const today = () => D.generated_et.slice(0, 10);
  const weekStart = (d) => addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const etTime = (t) => (!t ? '' : t.slice(0, 10) === today() ? `${hm(t)} ET` : `${mdhm(t)} ET`);
  const fmtN = (n) => (typeof n === 'number' && isFinite(n) ? n.toLocaleString('en-US') : null);
  const r2 = (x) => (typeof x === 'number' && isFinite(x) ? x.toFixed(2) : null);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const ms = (t) => Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10), +(t.slice(11, 13) || 0), +(t.slice(14, 16) || 0));
  const etParts = () => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const etNowMs = () => { const p = etParts(); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute); };
  // 現在的美東日期／時間（填寫表單的「今日」；頁面資料的 today() 是匯出時間）
  const etToday = () => { const p = etParts(); return `${p.year}-${p.month}-${p.day}`; };
  const etStamp = () => { const p = etParts(); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`; };
  const domain = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

  /* ---------- 頻道與單集 ---------- */
  const chan = (k) => D.channels.find((c) => c.key === k);
  const chName = (k) => (chan(k) || {}).name || k || '';
  const selChannels = () => D.channels.filter((c) => !S.ch || c.key === S.ch);
  const scopeLabel = () => (S.ch ? esc(chName(S.ch)) : `全部頻道 ${D.channels.length} 台`);
  const epsOf = (k) => D.episodes.filter((e) => !k || e.channel_key === k);
  const mainOn = (k, date) => D.episodes.find((e) => e.channel_key === k && e.date === date && e.is_main);
  const slotOn = (k, date) => D.slots.find((s) => s.channel_key === k && s.date === date);
  const src = (k) => (D.sources || []).find((s) => s.key === k) || { state: '資料中斷' };
  const srcDown = (k) => src(k).state === '資料中斷';
  // 紀錄來源：頁內直填（同步端點或本機）＋舊表單 CSV 讀回（data.json forms 結構保留）
  const fOn = (k) => syncLive() || !!(D.forms[k] && D.forms[k].state === '已接');
  const rowsOf = (kind, k) => allRows(kind).filter((r) => !k || r.channel_key === k);
  const saidFor = (e) => rowsOf('packaging').filter((r) => r.video_id === e.id);
  // 選題溝通的「今日」：現在的美東日期（頁面資料較舊時也不會把今天填的紀錄藏起來）
  const tday = () => { const a = etToday(), b = today(); return a > b ? a : b; };
  // 樣本不足的頻道只記錄、不判異常，排除在未處理計數之外
  const needsAction = (e) => !e.thin && e.detect && e.detect.state === '未見更換' && !saidFor(e).length;
  const HANDLED = ['已更換', '判定前已更換', '有 A/B 測試'];
  const isHandled = (e) => e.detect && e.detect.low && (HANDLED.includes(e.detect.state) || saidFor(e).length > 0);
  // 只接受 11 碼 [A-Za-z0-9_-] 的公開影片 ID；格式不對就不組網址、不顯示圖
  const VID_RE = /^[A-Za-z0-9_-]{11}$/;
  const vidOf = (e) => { const v = e && (e.video_id || e.id); return typeof v === 'string' && VID_RE.test(v) ? v : null; };
  const ytUrl = (v) => (VID_RE.test(v || '') ? `https://www.youtube.com/watch?v=${v}` : '');
  const thumbUrl = (v, q) => (VID_RE.test(v || '') ? `https://i.ytimg.com/vi/${v}/${q || 'mqdefault'}.jpg` : '');
  const ytLink = (e) => ytUrl(vidOf(e));
  const thumb = (e, q) => thumbUrl(vidOf(e), q);
  const REDUCED = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------- 圖示 ---------- */
  const ICO = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
    alert: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4.5M12 17.2v.3"/>',
    chat: '<path d="M4 5h16v11H10l-5 3.5V16H4z"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    img: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M6.5 16l4-4 3 3 2-2 2.5 2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
    trend: '<path d="M3.5 17l5.5-6 3.5 3.5L20 7"/><path d="M15 7h5v5"/>',
    report: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="3"/><path d="M10.5 17.5h3"/>',
    users: '<circle cx="9" cy="9" r="3.5"/><path d="M3 19.5c.7-3.3 3-5 6-5s5.3 1.7 6 5"/><path d="M16 5.6a3.3 3.3 0 0 1 0 6.6M18.5 14.8c1.4.8 2.2 2.4 2.5 4.7"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    pen: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
  };
  const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICO[k] || ICO.grid}</svg>`;

  /* ---------- 徽章 ---------- */
  const ICON_OUT = '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 2l8 8M4.5 3.2 6 1.7a2.3 2.3 0 0 1 3.3 3.3L7.8 6.5M7.5 8.8 6 10.3A2.3 2.3 0 0 1 2.7 7L4.2 5.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  const badge = (text, tone) => `<span class="badge b-${tone}">${tone === 'outage' ? ICON_OUT : ''}${esc(text)}</span>`;
  const OUTAGE = () => badge('資料中斷', 'outage');
  const SRC_TONE = { 正常: 'ok', 資料中斷: 'outage', 待串接: 'pending', 待同步: 'pending', 人工投遞: 'manual', 本機預覽: 'warn', 測試端點: 'info', 連線中: 'info' };
  const srcBadge = (st) => badge(st, SRC_TONE[st] || 'muted');
  const VERD = { 正常: ['流量正常', 'ok'], 待觀察: ['待觀察', 'warn'], 異常: ['流量偏低', 'bad'] };
  const ratioTone = (e) => ({ 正常: 'good', 待觀察: 'low', 異常: 'bad' }[e.official.verdict] || '');

  function verdictBadge(e) {
    if (!e) return '';
    if (e.verdict_state === '已判定') {
      if (e.official.ratio == null) return OUTAGE();
      const v = VERD[e.official.verdict] || [e.official.verdict, 'muted'];
      return badge(v[0], v[1]);
    }
    if (e.verdict_state === '等待') return badge('判定中', 'info');
    if (e.verdict_state === '資料中斷') return OUTAGE();
    if (/樣本不足/.test(e.verdict_state)) return badge('樣本不足', 'muted');
    return badge(e.verdict_state, 'muted');
  }
  const ratioOf = (e) => (e && e.verdict_state === '已判定' ? r2(e.official.ratio) : null);
  function packageBadge(e) {
    const d = e.detect || {};
    const pk = e.package || {};
    switch (d.state) {
      case '流量正常': return '<span class="na">不需處理</span>';
      case '已更換': return badge('已換包裝', 'ok') + (d.gap_h != null ? `<span class="na">判定後 ${d.gap_h} 小時</span>` : '');
      case '判定前已更換': return badge('已換包裝', 'ok') + `<span class="na">判定前已更換 ${esc(hm(d.first_action_et))}</span>`;
      case '有 A/B 測試': return badge(pk.ab && pk.ab.status === '測試中' ? 'A/B 測試中' : 'A/B 測試', 'ok');
      case '未見更換': return (e.thin ? badge('未換 · 樣本不足', 'muted') : badge('未換', 'bad')) + `<span class="na">截至 ${esc(hm(D.status.title_log.last_round_et) || '最新一輪')} ET 未觀測到更換</span>`;
      case '資料中斷': return OUTAGE();
      case '後台沒讀': return badge('未取得', 'muted') + '<span class="na">後台沒讀</span>';
      case '包裝紀錄開始前': return badge('包裝紀錄開始前', 'muted');
      case '等待': return badge('判定中', 'info');
      default: return d.state ? badge(/樣本不足/.test(d.state) ? '樣本不足' : d.state, 'muted') : '';
    }
  }
  function timelyBadge(t) {
    if (!t) return '';
    switch (t.state) {
      case '及時': return badge('及時', 'ok');
      case '較晚': return badge(`較晚 · 檢查點後 ${t.late_h} 小時`, 'warn');
      case '未見處理': return badge('未見處理', 'bad');
      case '未到檢查點': return badge('未到檢查點', 'info');
      case '等下播': return badge('等下播', 'info');
      case '資料中斷': return OUTAGE();
      case '後台沒讀': return badge('未取得', 'muted');
      case '包裝紀錄開始前': return badge('包裝紀錄開始前', 'muted');
      default: return badge(t.state, 'muted');
    }
  }

  /* ---------- 頁內直填 × Google 試算表同步 ----------
     同步端點＝Apps Script 網頁應用程式（協議見後端說明）：GET ?action=ping／?action=list；POST text/plain JSON {code, sheet, record}。
     頁面讀 sync-config.json（只有公開欄位：endpoint、local_dev_fallback、list_limit；不含任何存取碼）。
     endpoint 空白＝本機預覽模式：送出只存在這台電腦的瀏覽器（localStorage），明確標示「僅存本機」，絕不宣稱已存到雲端。
     網址參數 ?sync=<網址> 只供測試覆寫，且只接受本機回環位址（127.0.0.1／localhost），狀態列標示「測試同步端點」。 */
  const SHEET = { topic: '選題溝通', packaging: '換包裝說明', host: '主持人溝通閉環', promo: '推廣動作' };
  const LS = { code: 'kxcm.team-code', signer: 'kxcm.signer', local: 'kxcm.local-records.v1' };
  function emptyBox() { return { topic: [], packaging: [], host: [], promo: [] }; }
  const SY = { mode: 'checking', endpoint: '', test: false, limit: 200, fallback: true, timeout: 0, retryDelay: 1200, retrying: false, connecting: false, remote: emptyBox(), local: emptyBox(), pending: emptyBox(), ver: 0, fresh: new Set(), animOnce: new Set() };
  const syncLive = () => SY.mode === 'local' || SY.mode === 'cloud' || SY.mode === 'test';
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { if (v == null || v === '') localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const kindOf = (key) => (key.indexOf('promo') === 0 ? 'promo' : key);
  const unq = (s) => String(s == null ? '' : s).replace(/^'(?=[=+\-@])/, '');   // 試算表防公式注入加的單引號，顯示時拿掉
  const safeHttp = (u) => { const s = String(u || '').trim(); if (!/^https?:\/\//i.test(s)) return ''; try { return new URL(s).protocol.match(/^https?:$/) ? s : ''; } catch (e) { return ''; } };
  const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
  const EMAIL_UI = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
  const EMAIL_MSG = '請勿填入電子郵件等個資（公開頁面）';
  const chByName = (n) => D.channels.find((c) => c.name === n);
  const OPT = {
    topicMethod: ['電話', '語音', '文字', '編輯提供免勾', '未溝通'],
    topicResult: ['已定題', '待確認', '沿用編輯選題', '暫緩'],
    pkActions: ['換縮圖', '換標題', 'A/B 測試', '維持原包裝'],
    pkReason: ['時政熱點已過', '平台限流', '標題太長', '縮圖辨識度不足', '常青內容', '其他'],
    hostMethod: ['電話', '語音', '文字', '當面'],
    hostReaction: ['認同並採納', '部分認同', '需再觀察', '暫不調整'],
    hostAdopted: ['已採用', '待確認', '未採用'],
    promoTarget: ['會員', '會員節目', '短號'],
    promoGeneral: ['社區貼文', '預告片(放主節目裡)', '預告片(單獨長片)', '預告片(Shorts)', '主持人口播', '會員網首頁大圖置頂', '限時免費公開觀看', '附會員網連結'],
    promoSms: ['短號口播卡片', '短號字幕條', '短號二維碼'],
  };
  const COMM_METHODS = ['電話', '語音', '文字'];
  const SMS_MATERIAL = OPT.promoSms;

  /* ---- 紀錄正規化：同步端點／本機的紀錄 → 頁面沿用的 forms 讀回結構 ---- */
  function normRec(kind, raw, st) {
    const r = {};
    Object.keys(raw || {}).forEach((k) => { r[k] = unq(raw[k]); });
    const c = chByName(r.channel);
    const base = { id: r.id, ts: r.submitted_at_et || '', channel: r.channel || '', channel_key: c ? c.key : null, by: r.submitted_by || '', _st: st };
    if (kind === 'topic') {
      const comm = r.communicated === '是';
      const status = comm ? `已溝通（${r.method || '方式未填'}）` : r.method === '編輯提供免勾' ? '由編輯提供、免勾' : '未溝通';
      return Object.assign(base, { date: r.date_et, topic: r.topic_title || '', status, method: r.method || '', result: r.result || '', note: r.notes || '' });
    }
    if (kind === 'packaging') {
      const v = VID_RE.test(r.video_id || '') ? r.video_id : null;
      return Object.assign(base, { date: r.date_et, video_id: v, link: ytUrl(v), title: r.episode_title || '', action: r.actions || '', reason: r.reason || '', note: r.notes || '' });
    }
    if (kind === 'host') {
      return Object.assign(base, { date: r.comm_date_et, method: r.method || '', episodes: r.episodes || '', said: r.summary || '', reaction: r.host_reaction || '',
        adopted: r.adopted || '', adopted_from: r.adopted === '已採用' ? r.comm_date_et : '', next: r.next_step || '' });
    }
    return Object.assign(base, { date: r.date_et, target: r.target || '', items: r.items || '', link: safeHttp(r.link), note: r.notes || '' });
  }
  // 舊表單 CSV 讀回的列（data.json forms.*.rows）補成同一形狀
  function legacyRow(kind, r) {
    const x = Object.assign({ _st: 'csv' }, r);
    if (kind === 'promo') { x.items = [r.type, r.checklist].filter(Boolean).join('、'); x.note = [r.script, r.material, r.note].filter(Boolean).join(' · '); }
    if (kind === 'packaging') { x.title = ''; x.reason = [r.purpose, r.reason].filter(Boolean).join(' · '); }
    return x;
  }
  let rowsCache = null, rowsVer = -1;
  function allRows(kind) {
    if (rowsVer !== SY.ver || !rowsCache) {
      rowsCache = {};
      Object.keys(SHEET).forEach((k) => {
        const live = SY.mode === 'local' ? SY.local[k] : (SY.mode === 'cloud' || SY.mode === 'test') ? SY.remote[k] : [];
        const f = D.forms[k];
        const legacy = f && f.state === '已接' ? (f._norm || (f._norm = f.rows.map((r) => legacyRow(k, r)))) : [];
        rowsCache[k] = SY.pending[k].concat(live, legacy);
      });
      rowsVer = SY.ver;
    }
    return rowsCache[kind] || [];
  }
  const bump = () => { SY.ver++; };

  /* ---- 狀態文字（誠實顯示：本機／測試端點／正式雲端／失敗） ---- */
  function modeInfo() {
    switch (SY.mode) {
      case 'local': return { pill: '本機預覽模式（尚未綁定雲端試算表）', badge: ['本機預覽 · 僅存本機', 'warn'], line: '本機預覽：送出只存在這台電腦的瀏覽器（僅存本機，尚未同步雲端）', src: '本機預覽', srcTime: '僅存本機' };
      case 'cloud': return { pill: '已連線 Google 試算表', badge: ['已連線試算表', 'ok'], line: '送出後寫入 Google 試算表，重新整理會從試算表讀回', src: '正常', srcTime: '即時讀回' };
      case 'test': return { pill: '已連線測試同步端點（非正式雲端）', badge: ['測試同步端點', 'info'], line: '測試同步端點：資料只送到測試用端點，不是正式雲端試算表', src: '測試端點', srcTime: '非正式雲端' };
      case 'fail': return { pill: SY.test ? '測試同步端點連線失敗' : '雲端試算表連線失敗', badge: [SY.test ? '測試端點連線失敗' : '雲端連線失敗', 'outage'], line: `${SY.test ? '測試同步端點' : '雲端試算表'}連線失敗：目前無法送出，也讀不到紀錄（不顯示 0）`, src: '資料中斷', srcTime: '連線失敗' };
      case 'off': return { pill: '尚未綁定雲端試算表（暫停填寫）', badge: ['尚未綁定', 'pending'], line: '尚未綁定雲端試算表，暫停填寫', src: '待串接', srcTime: '尚未綁定' };
      default: return SY.retrying
        ? { pill: SY.test ? '正在重新連線測試同步端點…' : '正在重新連線試算表…', badge: ['連線中', 'info'], line: '第一次連線沒有回應，正在自動重新連線…', src: '連線中', srcTime: '連線中' }
        : { pill: SY.test ? '測試同步端點連線中…' : '雲端試算表連線中…', badge: ['連線中', 'info'], line: '正在連線同步端點…', src: '連線中', srcTime: '連線中' };
    }
  }
  const syncBadge = () => { const m = modeInfo(); return badge(m.badge[0], m.badge[1]); };
  // 計數格：可讀到紀錄就顯示數字；連線中／失敗／未綁定照實顯示，不顯示 0
  const noRec = () => (SY.mode === 'checking' ? '<span class="na">連線中</span>' : SY.mode === 'fail' ? OUTAGE() : '<span class="na">尚未綁定</span>');
  function stBadge(r) {
    const out = [];
    if (SY.fresh.has(r.id)) out.push(badge('剛送出', 'new'));
    if (r._st === 'pending') out.push(badge('送出中', 'info'));
    else if (r._st === 'local') out.push(badge('僅存本機', 'warn'));
    else if (r._st === 'saved') out.push(badge(SY.test ? '已存測試端點' : '已存試算表', 'ok'));
    else if (r._st === 'csv') out.push(badge('表單回覆', 'muted'));
    return out.join('');
  }
  const stMini = (r) => (r._st === 'pending' ? badge('送出中', 'info') : r._st === 'local' ? badge('僅存本機', 'warn') : '') + (SY.fresh.has(r.id) ? badge('剛送出', 'new') : '');
  const newCls = (r) => [SY.fresh.has(r.id) ? 'is-new' : '', SY.animOnce.has(r.id) ? 'anim-in' : ''].filter(Boolean).join(' ');
  const rowCls = (r) => (newCls(r) ? ` class="${newCls(r)}"` : '');
  const commBadge = (r) => `${badge(r.status || '未填', /^已溝通/.test(r.status || '') ? 'ok' : /免勾/.test(r.status || '') ? 'muted' : 'warn')}${r.result ? `<span class="na">${esc(r.result)}</span>` : ''}`;
  const REACT_TONE = { 同意: 'ok', 認同並採納: 'ok', 部分認同: 'info', 需再觀察: 'warn', 不同意: 'warn', 暫不調整: 'muted' };

  function formStateBadge() { return syncBadge(); }
  function formCount(kind, k, pred, tab) {
    if (!fOn(kind)) return noRec();
    const n = rowsOf(kind, k).filter(pred).length;
    return n && tab ? `<button class="linkbtn num" data-gotab="${esc(tab)}" data-tch="${esc(k || '')}">${fmtN(n)}</button>` : `<span class="num">${fmtN(n)}</span>`;
  }
  // 計數 KPI：讀得到＝白卡數字；連線中＝待串接灰；連線失敗＝資料中斷灰
  function countKpi(kind, ic, label, n) {
    if (fOn(kind)) return kpi('white', ic, label, kv(fmtN(n), '筆'), `<span>${scopeLabel()}${SY.mode === 'local' ? ' · 僅存本機' : SY.mode === 'test' ? ' · 測試端點' : ''}</span>`);
    if (SY.mode === 'fail') return kpi('gray', ic, label, kstate(OUTAGE()), `<span>${esc(modeInfo().pill)}，不顯示 0</span>`);
    return kpi('soft', ic, label, kstate(syncBadge()), `<span>${esc(modeInfo().pill)}</span>`);
  }
  function syncPlaceholder(title) {
    if (SY.mode === 'fail') return `<div class="card"><div class="card-head"><h3 class="card-title">${esc(title)} ${OUTAGE()}</h3></div><p class="note">${esc(modeInfo().line)}。</p></div>`;
    return `<div class="card pending"><div class="card-head"><h3 class="card-title">${esc(title)}</h3>${syncBadge()}</div><p class="note">${esc(modeInfo().line)}。</p></div>`;
  }

  /* ---- 草稿、錯誤、展開狀態（重繪不會清掉正在填的內容） ---- */
  const F = {}, FE = {}, FS = {}, FOPEN = {};
  let pendingForm = null;
  function draft(key) {
    if (!F[key]) {
      const k = kindOf(key);
      F[key] = k === 'topic' ? { channel: '', communicated: false, method: '', result: '', topic_title: '', notes: '' }
        : k === 'packaging' ? { channel: '', video_id: '', actions: [], reason: '', notes: '' }
          : k === 'host' ? { channel: '', comm_date_et: etToday(), method: '', episodes: '', summary: '', host_reaction: '', adopted: '', next_step: '' }
            : { channel: '', target: key === 'promo-sms' ? '短號' : '會員', items: [], link: '', notes: '' };
    }
    return F[key];
  }
  const chOf = (key) => { const d = draft(key); return d.channel || S.ch || ''; };
  const errOf = (key, f) => (FE[key] || {})[f] || '';
  const fid = (key, f) => `f-${key}-${f}`;

  /* ---- 欄位元件 ---- */
  function fld(key, f, label, control, opts) {
    const o = opts || {}, e = errOf(key, f);
    return `<div class="fld${o.cls ? ' ' + o.cls : ''}${e ? ' has-err' : ''}" data-fld="${f}">
      <label class="fld-l" for="${fid(key, f)}">${esc(label)}${o.req ? '<span class="req" aria-hidden="true">＊</span>' : ''}${o.opt ? '<span class="fld-opt">選填</span>' : ''}</label>
      ${control}${o.hint ? `<p class="fld-hint" id="${fid(key, f)}-h">${o.hint}</p>` : ''}<p class="fld-err" id="${fid(key, f)}-e">${esc(e)}</p></div>`;
  }
  const aria = (key, f) => `id="${fid(key, f)}" data-f="${f}" aria-describedby="${fid(key, f)}-e"${errOf(key, f) ? ' aria-invalid="true"' : ''}`;
  const txt = (key, f, max, ph) => `<input type="text" ${aria(key, f)} maxlength="${max}" autocomplete="off" value="${esc(draft(key)[f] || '')}"${ph ? ` placeholder="${esc(ph)}"` : ''}>`;
  const area = (key, f, max, ph) => `<textarea ${aria(key, f)} maxlength="${max}" rows="3"${ph ? ` placeholder="${esc(ph)}"` : ''}>${esc(draft(key)[f] || '')}</textarea>`;
  function chSelect(key) {
    const cur = chOf(key);
    const groups = [...D.managers, '未定'].map((m) => {
      const l = D.channels.filter((c) => (m === '未定' ? !D.managers.includes(c.manager) : c.manager === m));
      return l.length ? `<optgroup label="${esc(m)}">${l.map((c) => `<option value="${esc(c.key)}"${c.key === cur ? ' selected' : ''}>${esc(c.name)}（${esc(c.manager)}）</option>`).join('')}</optgroup>` : '';
    }).join('');
    return `<select ${aria(key, 'channel')} required><option value=""${cur ? '' : ' selected'}>請選擇頻道</option>${groups}</select>`;
  }
  function choice(key, f, label, list, multi, opts) {
    const o = opts || {}, d = draft(key), e = errOf(key, f);
    const on = (v) => (multi ? (d[f] || []).includes(v) : d[f] === v);
    const box = (v) => `<label class="opt${multi ? ' multi' : ''}"><input type="${multi ? 'checkbox' : 'radio'}" name="${key}-${f}" value="${esc(v)}" data-f="${f}"${on(v) ? ' checked' : ''}><span>${multi ? '<i class="opt-tick" aria-hidden="true"></i>' : ''}${esc(v)}</span></label>`;
    const groups = o.groups ? o.groups.map(([gl, gv]) => `<div class="opt-group"><span class="opt-gl">${esc(gl)}</span><div class="opt-row">${gv.map(box).join('')}</div></div>`).join('') : `<div class="opt-row">${list.map(box).join('')}</div>`;
    return `<fieldset class="fld opts${e ? ' has-err' : ''}" data-fld="${f}" aria-describedby="${fid(key, f)}-e"><legend class="fld-l">${esc(label)}${o.req ? '<span class="req" aria-hidden="true">＊</span>' : ''}${o.hint ? `<span class="fld-opt">${esc(o.hint)}</span>` : ''}</legend>${groups}<p class="fld-err" id="${fid(key, f)}-e">${esc(e)}</p></fieldset>`;
  }
  function submitRow(key, label) {
    const sending = FS[key] === 'sending', m = modeInfo();
    const fe = errOf(key, '_form');
    return `<div class="ifx-actions"><button type="submit" class="btn" data-submit${sending ? ' disabled aria-busy="true"' : ''}>${sending ? '送出中…' : esc(label)}</button>
        <span class="ifx-mode is-${SY.mode}"><i aria-hidden="true"></i>${esc(m.line)}</span></div>
      <p class="ifx-form-err${fe ? ' on' : ''}" role="alert">${esc(fe)}</p>
      <p class="ifx-privacy">${icon('alert')}公開頁面、請勿填入個資或未公開資訊（含電子郵件的內容會被擋下）</p>`;
  }
  function recentBox(title, rows, item, empty) {
    return `<div class="rc-head"><h4>${esc(title)}</h4><span class="na">${rows.length ? `最近 ${Math.min(rows.length, 6)} 筆` : ''}</span></div>
      ${rows.length ? `<ul class="rc-list">${rows.slice(0, 6).map((r) => `<li class="rc${newCls(r) ? ' ' + newCls(r) : ''}"><div class="rc-top"><b>${esc(r.channel || chName(r.channel_key))}</b><span class="na">${esc(md(r.date))}</span>${stBadge(r)}</div>${item(r)}</li>`).join('')}</ul>`
        : `<p class="rc-empty">${syncLive() ? esc(empty) : esc(modeInfo().line)}</p>`}`;
  }
  function ifxCard(key, o) {
    const open = FOPEN[key] !== false;
    return `<details class="card ifx" id="ifx-${key}" data-ifx="${key}"${open ? ' open' : ''}>
      <span class="ifx-glow" aria-hidden="true"></span>
      <summary class="ifx-head"><span class="ib ib-${o.tone}" aria-hidden="true">${icon(o.icon)}</span>
        <span class="ifx-title"><b>${esc(o.title)}</b><span class="ifx-sub">${o.sub}</span></span>
        <span class="ifx-badges">${syncBadge()}</span><span class="ifx-tg"><span class="when-open">收合</span><span class="when-closed">展開填寫</span></span></summary>
      ${dtBody(`<div class="ifx-grid"><form class="ifx-form" data-form="${key}" novalidate aria-label="${esc(o.title)}">${o.body}${submitRow(key, o.submit)}</form>
        <aside class="ifx-recent" aria-label="${esc(o.recentTitle)}">${o.recent}</aside></div>`)}
    </details>`;
  }

  /* ---- 1. 選題溝通 ---- */
  function topicCard() {
    const key = 'topic', d = draft(key), c = chan(chOf(key));
    const T = D.topics;
    const titles = T && T.groups ? [...new Set(T.groups.flatMap((g) => g.items.map((it) => it.title)))].slice(0, 40) : [];
    const rows = rowsOf('topic', S.ch).filter((r) => r.date === tday());
    const body = `<div class="fld-row">${fld(key, 'channel', '頻道', chSelect(key), { req: true, hint: `<span data-mgr>${c ? `負責經理：${esc(c.manager)}` : '選了頻道會顯示負責經理'}</span>` })}
        <div class="fld"><span class="fld-l">日期（ET）</span><p class="fld-static">${esc(md(etToday()))}（${wd(etToday())}）· 今日</p></div></div>
      <button type="button" class="bigswitch" role="switch" aria-checked="${d.communicated ? 'true' : 'false'}" data-switch="communicated" id="${fid(key, 'communicated')}">
        <span class="sw-track" aria-hidden="true"><span class="sw-knob"></span></span>
        <span class="sw-text"><b>今日已與主持人溝通選題</b><span class="sw-state" data-on="已溝通" data-off="尚未勾選"></span></span></button>
      ${choice(key, 'method', '溝通方式', OPT.topicMethod, false, { req: true })}
      ${choice(key, 'result', '溝通結果', OPT.topicResult, false, { hint: '選填' })}
      ${fld(key, 'topic_title', '今日選題', `${txt(key, 'topic_title', 120, '可直接輸入，或從網盤選題挑一則').replace('<input type="text"', titles.length ? '<input type="text" list="dl-topic"' : '<input type="text"')}${titles.length ? `<datalist id="dl-topic">${titles.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>` : ''}`, { opt: true })}
      ${fld(key, 'notes', '簡短備註', txt(key, 'notes', 200, '例：主持人想延後一天'), { opt: true })}`;
    return ifxCard(key, { title: '選題溝通', sub: '頁內直接填 · 送出後即時更新下方表格與總覽', icon: 'chat', tone: 'lime', submit: '送出選題溝通', body,
      recentTitle: '今日已送出', recent: recentBox(`今日已送出（${rows.length}）`, rows, (r) => `<div class="rc-main">${esc(r.topic || '（未填選題）')}</div><div class="cell-stack">${commBadge(r)}</div>${r.note ? `<p class="rc-sub">${esc(r.note)}</p>` : ''}`, '今天還沒有送出的選題溝通紀錄。') });
  }

  /* ---- 2. 換包裝說明 ---- */
  function pkEpisodes(chKey, keep) {
    const d7 = addDays(today(), -6);
    const eps = D.episodes.filter((e) => e.channel_key === chKey && vidOf(e));
    const todo = eps.filter((e) => e.date >= d7 && needsAction(e));
    const low = eps.filter((e) => !todo.includes(e) && e.detect && e.detect.low).slice(0, 30);
    const rest = eps.filter((e) => !todo.includes(e) && !low.includes(e)).slice(0, 30);
    if (keep && ![...todo, ...low, ...rest].some((e) => e.id === keep)) {
      const e = D.episodes.find((x) => x.id === keep && x.channel_key === chKey);
      if (e) rest.unshift(e);
    }
    return { todo, low, rest };
  }
  function packagingCard() {
    const key = 'packaging', d = draft(key), ck = chOf(key);
    const G = ck ? pkEpisodes(ck, d.video_id) : null;
    const opt = (e, flag) => `<option value="${esc(e.id)}"${e.id === d.video_id ? ' selected' : ''}>${esc(md(e.date))}｜${flag}${esc(short(e.title, 34))}</option>`;
    const epSel = !ck ? `<select ${aria(key, 'video_id')} disabled><option value="">先選頻道</option></select>`
      : `<select ${aria(key, 'video_id')} required><option value="">請選擇單集</option>
        ${G.todo.length ? `<optgroup label="需處理（流量偏低、未見更換）">${G.todo.map((e) => opt(e, '【需處理】')).join('')}</optgroup>` : ''}
        ${G.low.length ? `<optgroup label="流量偏低">${G.low.map((e) => opt(e, '【偏低】')).join('')}</optgroup>` : ''}
        ${G.rest.length ? `<optgroup label="其他近期單集">${G.rest.map((e) => opt(e, '')).join('')}</optgroup>` : ''}</select>`;
    const e = d.video_id && D.episodes.find((x) => x.id === d.video_id);
    const pv = e ? `<div class="pv"><span class="pv-media"><img class="pv-img" src="${esc(thumbUrl(vidOf(e)))}" alt="" loading="lazy" decoding="async" width="128" height="72"></span>
        <div class="pv-body"><b>${esc(short(e.title, 60))}</b><div class="cell-stack">${verdictBadge(e)}${ratioOf(e) ? `<span class="ratio ${ratioTone(e)}">${ratioOf(e)}</span>` : ''}<span class="na">${esc(mdhm(e.start_et))} ET</span></div></div></div>` : '';
    const rows = rowsOf('packaging', S.ch);
    const hint = ck && G && G.todo.length ? `這台近 7 天有 <b>${G.todo.length}</b> 集需處理，已排在最前面` : ck ? '優先列出流量偏低的單集' : '';
    const body = `<div class="fld-row">${fld(key, 'channel', '頻道', chSelect(key), { req: true })}
        ${fld(key, 'video_id', '單集', epSel, { req: true, hint })}</div>${pv}
      ${choice(key, 'actions', '這次的處理（可複選）', OPT.pkActions, true, { req: true })}
      ${fld(key, 'reason', '原因', `<select ${aria(key, 'reason')} required><option value="">請選擇原因</option>${OPT.pkReason.map((x) => `<option${d.reason === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`, { req: true })}
      ${fld(key, 'notes', '備註', txt(key, 'notes', 200, '例：改成問句標題、縮圖放主持人特寫'), { opt: true })}`;
    return ifxCard(key, { title: '換包裝說明', sub: '單集列表每列都有「填說明」· 有說明就算已處理', icon: 'img', tone: 'orange', submit: '送出換包裝說明', body,
      recentTitle: '已填說明', recent: recentBox(`已填說明（${rows.length}）`, rows, (r) => {
        const ep = r.video_id && D.episodes.find((x) => x.id === r.video_id);
        return `<div class="rc-main">${ep ? `<button type="button" class="linkbtn" data-ep="${esc(ep.id)}">${esc(short(ep.title, 46))}</button>` : esc(short(r.title || '（單集）', 46))}</div>
          <div class="cell-stack">${(r.action || '已說明').split('、').map((a) => badge(a, 'ok')).join('')}${r.reason ? `<span class="na">${esc(r.reason)}</span>` : ''}</div>${r.note ? `<p class="rc-sub">${esc(r.note)}</p>` : ''}`;
      }, '還沒有填過換包裝說明。') });
  }

  /* ---- 3. 主持人溝通閉環 ---- */
  const epToken = (e) => `${md(e.date)}《${short(String(e.title || '').replace(/[《》]/g, ''), 16)}》`;
  const tokensOf = (s) => String(s || '').split('；').map((x) => x.trim()).filter(Boolean);
  function hostCard() {
    const key = 'host', d = draft(key), ck = chOf(key);
    const eps = ck ? D.episodes.filter((e) => e.channel_key === ck && e.is_main).slice(0, 8) : [];
    const toks = tokensOf(d.episodes);
    const chips = !ck ? '<p class="fld-hint">先選頻道，這裡會列出近期主節目，點一下就加入</p>'
      : eps.length ? `<div class="ep-chips" role="group" aria-label="近期單集，點選加入">${eps.map((e) => { const t = epToken(e); return `<button type="button" class="ep-chip" data-chip="${esc(t)}" aria-pressed="${toks.includes(t)}">${esc(t)}</button>`; }).join('')}</div>`
        : '<p class="fld-hint">這台近期沒有主節目紀錄，可直接手填</p>';
    const rows = rowsOf('host', S.ch);
    const body = `<div class="fld-row">${fld(key, 'channel', '頻道', chSelect(key), { req: true })}
        ${fld(key, 'comm_date_et', '溝通日期（ET）', `<input type="date" ${aria(key, 'comm_date_et')} value="${esc(d.comm_date_et || '')}" max="${esc(addDays(etToday(), 1))}" required>`, { req: true })}</div>
      ${choice(key, 'method', '溝通方式', OPT.hostMethod, false, { req: true })}
      ${fld(key, 'episodes', '針對哪幾集', `${txt(key, 'episodes', 200, '手填，或點下方近期單集')}${chips}`, { opt: true })}
      ${fld(key, 'summary', '重點摘要', area(key, 'summary', 300, '跟主持人講了什麼（不要寫未公開資訊）'), { req: true })}
      ${choice(key, 'host_reaction', '主持人反應', OPT.hostReaction, false)}
      ${choice(key, 'adopted', '是否採用', OPT.hostAdopted, false)}
      ${fld(key, 'next_step', '下一步', txt(key, 'next_step', 200, '例：下週一再看比值'), { opt: true })}`;
    return ifxCard(key, { title: '主持人溝通閉環', sub: '已提出 → 主持人回覆 → 是否採用 → 採用後變化', icon: 'users', tone: 'orchid', submit: '送出主持人溝通', body,
      recentTitle: '最近溝通紀錄', recent: recentBox(`最近溝通紀錄（${rows.length}）`, rows, (r) => `<div class="rc-main">${esc(short(r.said, 60))}</div>
        <div class="cell-stack">${r.reaction ? badge(r.reaction, REACT_TONE[r.reaction] || 'muted') : ''}${r.adopted ? `<span class="na">${esc(r.adopted)}</span>` : ''}${r.method ? `<span class="na">${esc(r.method)}</span>` : ''}</div>${r.next ? `<p class="rc-sub">下一步：${esc(r.next)}</p>` : ''}`, '還沒有主持人溝通紀錄。') });
  }

  /* ---- 4. 推廣動作（會員頁、短號頁共用同一元件） ---- */
  function promoCard(place) {
    const key = `promo-${place}`, d = draft(key);
    const sms = place === 'sms';
    const rows = rowsOf('promo', S.ch).filter((r) => (sms ? /短號/.test(r.target || '') : !/短號/.test(r.target || '')));
    const groups = sms ? [['短號素材', OPT.promoSms], ['通用與會員', OPT.promoGeneral]] : [['通用與會員', OPT.promoGeneral], ['短號素材', OPT.promoSms]];
    const body = `<div class="fld-row">${fld(key, 'channel', '頻道', chSelect(key), { req: true })}
        ${choice(key, 'target', '推廣對象', OPT.promoTarget, false, { req: true })}</div>
      ${choice(key, 'items', '推廣項目（可複選）', null, true, { req: true, groups })}
      ${fld(key, 'link', '連結', `<input type="url" ${aria(key, 'link')} maxlength="300" autocomplete="off" inputmode="url" value="${esc(d.link || '')}" placeholder="只接受 http 或 https 開頭的公開連結">`, { opt: true })}
      ${fld(key, 'notes', '備註', txt(key, 'notes', 200, sms ? '例：口播在第 12 分鐘、卡片停 8 秒' : '例：預告片放在片尾'), { opt: true })}`;
    return ifxCard(key, { title: sms ? '短號推廣動作' : '推廣動作', sub: sms ? '推廣對象預設「短號」· 一次記一筆' : '會員／會員節目 · 一次記一筆', icon: sms ? 'phone' : 'star', tone: sms ? 'orange' : 'lime',
      submit: sms ? '送出短號推廣' : '送出推廣動作', body,
      recentTitle: '最近推廣動作', recent: recentBox(`最近推廣動作（${rows.length}）`, rows, (r) => `<div class="rc-main">${esc(r.items || '（未填項目）')}</div>
        <div class="cell-stack">${badge(r.target || '未填對象', 'manual')}${r.link ? `<a class="ext" href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">連結<span class="sr">（另開分頁）</span></a>` : ''}</div>${r.note ? `<p class="rc-sub">${esc(r.note)}</p>` : ''}`, sms ? '還沒有短號推廣紀錄。' : '還沒有會員推廣紀錄。') });
  }
  const CARDS = { topic: topicCard, packaging: packagingCard, host: hostCard, 'promo-membership': () => promoCard('membership'), 'promo-sms': () => promoCard('sms') };
  const FORM_TAB = { topic: 'topics', packaging: 'packaging', host: 'weekly', 'promo-membership': 'membership', 'promo-sms': 'sms' };

  /* ---- 總覽快速入口：直接切到對應分頁並捲動聚焦互動卡 ---- */
  const QUICK = {
    topic: { title: '選題溝通', purpose: '記今天選題、跟主持人怎麼溝通、結果如何。', cta: '填選題溝通', icon: 'chat', count: (r) => r.date === tday(), unit: '今日' },
    packaging: { title: '換包裝說明', purpose: '記換了什麼（縮圖／標題／A/B），或決定不換的原因。', cta: '填換包裝說明', icon: 'img', count: (r) => (r.date || '') >= addDays(today(), -6), unit: '近 7 天' },
    host: { title: '主持人溝通閉環', purpose: '記主持人回饋、反應、採用情形和下一步。', cta: '記主持人溝通', icon: 'users', count: (r) => (r.date || '') >= weekStart(today()), unit: '本週' },
    'promo-membership': { title: '推廣動作', purpose: '一次記一筆會員、會員節目或短號推廣。', cta: '記推廣動作', icon: 'star', count: (r) => (r.date || '') >= weekStart(today()), unit: '本週' },
  };
  function quickCard(key) {
    const q = QUICK[key], kind = kindOf(key);
    const n = fOn(kind) ? rowsOf(kind, S.ch).filter(q.count).length : null;
    return `<article class="card form-card">
      <span class="form-ico">${icon(q.icon)}</span>
      <h3 class="card-title">${esc(q.title)}</h3>
      <p>${esc(q.purpose)}</p>
      <p class="qc-count">${n == null ? noRec() : `${q.unit} <b class="num">${fmtN(n)}</b> 筆${SY.mode === 'local' ? '（僅存本機）' : ''}`}</p>
      <div class="actions"><button type="button" class="btn" data-goform="${key}">${esc(q.cta)}<span class="qc-arrow" aria-hidden="true">→</span></button>
        <span class="note">在頁內直接填 · 請勿填入個資或未公開資訊</span></div></article>`;
  }

  /* ---------- 共用元件 ---------- */
  const secHead = (title, sub, action) => `<div class="sec-head"><div><h2 tabindex="-1">${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${action || ''}</div>`;
  function pendingCard(title, desc, needs, state) {
    return `<section class="card pending"><div class="card-head"><h3 class="card-title">${esc(title)}</h3>${badge(state || '待串接', 'pending')}</div>
      <p class="note">${desc}</p>${needs && needs.length ? `<p class="needs-h">接入所需資訊</p><ul class="needs">${needs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>`;
  }
  const tableWrap = (label, inner, tall) => `<div class="tablewrap${tall ? ' tall' : ''}" tabindex="0" role="region" aria-label="${esc(label)}">${inner}</div><p class="scroll-hint">可左右捲動查看完整欄位</p>`;
  const rulesStrip = () => `<div class="rule-strip">
      <div><b>直播與首播</b>${esc(D.rules.text.live.replace(/^直播與首播：/, ''))}</div>
      <div><b>錄播</b>${esc(D.rules.text.recorded.replace(/^錄播：/, ''))}</div>
      <div><b>換標題縮圖「及時」</b>發佈（直播、首播為下播）後約 2 小時流量不好時，有沒有換縮圖／標題或做 A/B 測試</div></div>`;
  // KPI 卡（v6 Projector 節奏：每列白卡＋1–2 張青檸綠／柔粉紫重點卡）：
  // white（純白中性數字）/lime（青檸綠：核心正向指標、重點總覽）/orchid（柔粉紫：次要摘要、進行中亮點）；
  // 語意白卡：good（深綠數字：正常／達標）/bad（深紅數字：異常／未處理）/warn（深橙數字＋暖橘圖示：重點關注／待觀察）；
  // gray（資料中斷：清楚的灰）/soft（待串接：極淡暖白）
  const kpi = (tone, ic, label, main, foot) => `<article class="kpi k-${tone}"><span class="kpi-icon">${icon(ic)}</span><div class="kpi-body">${main}<h3 class="kpi-label">${label}</h3><div class="kpi-foot">${foot || ''}</div></div></article>`;
  // 卡片標題前的小圖示徽章：預設深炭；lime／orchid／orange 為裝飾點綴；ok／bad 只放在對應語意的區塊
  const ib = (ic, tone) => `<span class="ib${tone ? ` ib-${tone}` : ''}" aria-hidden="true">${icon(ic)}</span>`;
  // 滑動選中膠囊（篩選列、側欄共用三段結構）
  const IND = (cls) => `<span class="slide-ind ${cls}" aria-hidden="true"><i class="si-l"></i><i class="si-m"></i><i class="si-r"></i></span>`;
  // 可平滑展開的 details 內容包裝
  const dtBody = (inner) => `<div class="dt-body"><div class="dt-inner">${inner}</div></div>`;
  const kv = (v, unit) => `<div class="metric-v">${v}${unit ? `<small>${unit}</small>` : ''}</div>`;
  const kstate = (html) => `<div class="metric-state">${html}</div>`;
  const kpiRow = (cards) => `<div class="kpis${cards.length === 3 ? ' k3' : ''}">${cards.join('')}</div>`;
  // 圖表寬度：依 #main 實際寬度估算卡片內寬
  function colW(frac) {
    const mainW = $('#main').clientWidth || 900;
    const wide = window.innerWidth > 1180;
    const pad = window.innerWidth <= 560 ? 32 : 48;
    return Math.max(260, Math.round((wide ? mainW * frac - 10 : mainW) - pad));
  }
  const chartWidth = () => colW(1);

  /* ---------- 健康列、側欄、警示 ---------- */
  function renderHealth() {
    const SL = srcList();
    $('#health').innerHTML = '<span class="health-title">資料來源</span>' + SL.map((s) => {
      const cls = s.state === '資料中斷' ? 'is-outage' : (s.state === '待串接' || s.state === '待同步') ? 'is-pending' : s.state === '人工投遞' ? 'is-manual'
        : s.state === '本機預覽' ? 'is-local' : (s.state === '測試端點' || s.state === '連線中') ? 'is-test' : '';
      const time = s.last_et ? `<time class="src-time" datetime="${esc(s.last_et.replace(' ', 'T'))}">${esc(etTime(s.last_et))}</time>`
        : `<span class="src-time">${esc(s.time_text || (s.state === '待串接' ? '尚未串接' : '無更新時間'))}</span>`;
      return `<div class="src ${cls}" title="${esc(s.detail || '')}"><i class="src-dot" aria-hidden="true"></i><span class="src-name">${esc(s.label)}</span>${srcBadge(s.state)}${time}</div>`;
    }).join('');
    const cnt = {};
    SL.forEach((s) => { cnt[s.state] = (cnt[s.state] || 0) + 1; });
    const dot = { 正常: 'var(--dot-ok)', 人工投遞: 'var(--dot-manual)', 待串接: 'var(--dot-pending)', 待同步: 'var(--dot-pending)', 資料中斷: 'var(--dot-outage)',
      本機預覽: 'var(--orange)', 測試端點: 'var(--orchid-deep)', 連線中: 'var(--orchid-deep)' };
    $('#side-foot').innerHTML = `<div class="chips">${Object.entries(cnt).map(([k, n]) => `<span class="badge"><i style="background:${dot[k] || 'var(--surface)'}"></i>${n} ${esc(k)}</span>`).join('')}</div>
      <small>資料更新<br>${esc(D.generated_et)} ET<br>${D.channels.length} 台頻道 · ${D.managers.length} 位經理</small>`;
  }
  function renderAlerts() {
    const a = [];
    const age = Math.round((etNowMs() - ms(D.generated_et)) / 60000);
    if (age > 40) a.push(`<div class="alert warn" role="alert"><div><b>頁面資料已過期</b>：已 ${age >= 120 ? Math.round(age / 60) + ' 小時' : age + ' 分鐘'}沒有更新（最後匯出 ${esc(mdhm(D.generated_et))} ET），以下數字可能不是最新。</div></div>`);
    const st = D.status;
    const covered = new Set();
    (st.ongoing || []).forEach((o) => {
      covered.add(o.source);
      a.push(`<div class="alert outage"><div><b>資料中斷 · ${esc(o.source === '標題縮圖紀錄' ? 'Studio' : o.source)} · ${esc(etTime(o.start_et))} 起</b>：${esc(o.reason)}。影響：${o.source === '流量監測' ? '比值與判定' : '展示量、點擊率、包裝狀態'}；這段時間顯示「資料中斷」，不算沒處理。</div></div>`);
    });
    D.sources.filter((s) => s.state === '資料中斷').forEach((s) => {
      if ((s.key === 'traffic' && covered.has('流量監測')) || (s.key === 'title_log' && covered.has('標題縮圖紀錄'))) return;
      a.push(`<div class="alert outage"><div><b>資料中斷 · ${esc(s.label)}</b>：${esc(s.detail || '讀不到資料')}${s.last_et ? `（最後成功 ${esc(etTime(s.last_et))}）` : ''}。相關數字顯示「資料中斷」，不顯示 0。</div></div>`);
    });
    const recent = (st.outages || []).filter((o) => o.end_et && o.end_et >= addDays(today(), -2));
    if (recent.length) {
      a.push(`<div class="alert info"><div><b>近期中斷（已恢復）</b>：${recent.length} 段。這些時段的資料顯示「資料中斷」，不算沒處理。
        <details><summary>查看起訖時間</summary>${dtBody(`<ul style="margin:4px 0 0 1.2em;padding:0">${recent.map((o) => `<li>${esc(o.source)}　${esc(mdhm(o.start_et))}–${esc(o.end_et.slice(0, 10) === o.start_et.slice(0, 10) ? hm(o.end_et) : mdhm(o.end_et))} ET　${esc(o.reason)}</li>`).join('')}</ul>`)}</details></div></div>`);
    }
    // 每分鐘重算一次；內容沒變就不重寫（保留使用者已展開的「查看起訖時間」）
    const html = a.join('');
    if (html !== lastAlerts) { lastAlerts = html; $('#alerts').innerHTML = html; }
    const f = $('#fresh');
    f.textContent = `資料更新 ${D.generated_et} ET`;
    f.setAttribute('datetime', D.generated_et.replace(' ', 'T'));
  }

  /* ---------- 圖表（原生 SVG） ---------- */
  const f1 = (v) => (Math.round(v * 10) / 10).toString();
  function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
  // 單調三次曲線（不會衝過資料點，0 不會被畫成負值）
  function smoothPath(pts) {
    const n = pts.length;
    if (n < 2) return '';
    if (n === 2) return `M${f1(pts[0][0])},${f1(pts[0][1])}L${f1(pts[1][0])},${f1(pts[1][1])}`;
    const dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
      const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
      if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    let d = `M${f1(pts[0][0])},${f1(pts[0][1])}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += `C${f1(pts[i][0] + h)},${f1(pts[i][1] + t[i] * h)} ${f1(pts[i + 1][0] - h)},${f1(pts[i + 1][1] - t[i + 1] * h)} ${f1(pts[i + 1][0])},${f1(pts[i + 1][1])}`;
    }
    return d;
  }
  // 把含 null 的序列切成連續段（缺資料不連線、不補 0）
  function segments(vals) {
    const out = []; let cur = [];
    vals.forEach((v, i) => { if (v == null) { if (cur.length) out.push(cur); cur = []; } else cur.push(i); });
    if (cur.length) out.push(cur);
    return out;
  }
  // 漸變定義（SVG linearGradient）；線條用 userSpaceOnUse，水平線（高度 0）也不會消失
  // 顏色一律傳 CSS 變數（var(--ch-ok-1) 等，集中在 style.css :root）；stop-color 寫在 style 裡才能吃 var()
  const lg = (id, c0, c1, v, user) => `<linearGradient id="${id}" ${user ? `gradientUnits="userSpaceOnUse" x1="${user[0]}" y1="0" x2="${user[1]}" y2="0"` : v ? 'x1="0" y1="0" x2="0" y2="1"' : 'x1="0" y1="0" x2="1" y2="1"'}><stop offset="0" style="stop-color:${c0}"/><stop offset="1" style="stop-color:${c1}"/></linearGradient>`;
  // v6：正常＝青檸→綠；偏低＝珊瑚紅；中性序列＝深炭（極輕微同色漸變，整體偏平面）
  const PAL = {
    green: ['var(--ch-ok-1)', 'var(--ch-ok-2)'], bad: ['var(--ch-bad-1)', 'var(--ch-bad-2)'], main: ['var(--ch-neutral-1)', 'var(--ch-neutral-2)'],
  };
  const RING_GRAD = { ok: PAL.green, brand: PAL.main };
  // subHtml：選填，副字顯示用的 HTML（例如用 nowrap span 控制斷行）；tooltip 仍用純文字 sub
  function ring(value, total, tone, label, sub, subTitle, subHtml) {
    const r = 34, c = 2 * Math.PI * r;
    const ok = total > 0 && value != null;
    const p = ok ? value / total : 0;
    const pc = Math.round(p * 100);
    const txt = ok ? `${pc}%` : '—';
    const gid = `rg${++uid}`;
    const G = RING_GRAD[tone] || RING_GRAD.ok;
    const tip = `${label}：${ok ? `${fmtN(value)} / ${fmtN(total)}（${txt}）` : '資料中斷'}${sub ? `\n${sub}` : ''}`;
    return `<div><svg viewBox="0 0 90 90" role="img" aria-label="${esc(label)} ${ok ? `${value}／${total}` : '資料中斷'}">
      <defs>${lg(gid, G[0], G[1])}</defs>
      <circle cx="45" cy="45" r="${r}" fill="none" stroke="var(--line)" stroke-width="8" data-tip="${esc(tip)}"/>
      ${ok && p > 0 ? `<circle class="grow" style="--c:${c.toFixed(1)};--d:.2s" cx="45" cy="45" r="${r}" fill="none" stroke="url(#${gid})" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 45 45)" data-tip="${esc(tip)}"/>` : ''}
      <text x="45" y="51" text-anchor="middle" font-size="18" font-weight="750" fill="var(--ink)" pointer-events="none"${ok ? ' data-count' : ''}>${txt}</text></svg>
      <p>${esc(label)}</p><small${subTitle ? ` title="${esc(subTitle)}"` : ''}>${ok ? `${fmtN(value)} / ${fmtN(total)}` : '資料中斷'}${sub ? ` · ${subHtml || sub}` : ''}</small></div>`;
  }
  // 青檸→綠＝正常；淡青檸＝偏低已處理；珊瑚紅＝偏低未處理；暖橘＝需留意；柔粉紫＝判定中；柔灰／灰＝樣本不足／資料中斷
  const CAT_GRAD = { normal: PAL.green, low_handled: ['var(--ch-handled-1)', 'var(--ch-handled-2)'], low_unhandled: PAL.bad,
    low_other: ['var(--ch-warn-1)', 'var(--ch-warn-2)'], waiting: ['var(--ch-wait-1)', 'var(--ch-wait-2)'], insufficient: ['var(--ch-thin-1)', 'var(--ch-thin-2)'], outage: ['var(--ch-out-1)', 'var(--ch-out-2)'] };
  const CAT_COLOR = Object.fromEntries(Object.entries(CAT_GRAD).map(([k, g]) => [k, `linear-gradient(135deg, ${g[0]}, ${g[1]})`]));
  function donut(dist, labels, order, centerLabel) {
    const total = order.reduce((s, k) => s + (dist[k] || 0), 0);
    const R = 82, sw = 22, C = 2 * Math.PI * R;
    const segs = order.filter((k) => dist[k] > 0);
    const gap = segs.length > 1 ? 3 : 0;
    const gid = `dn${++uid}`;
    let off = 0, arcs = '', defs = '';
    segs.forEach((k, i) => {
      const len = (dist[k] / total) * C;
      defs += lg(`${gid}${k}`, CAT_GRAD[k][0], CAT_GRAD[k][1]);
      const tip = `${labels[k]}：${dist[k]} 集（${Math.round((dist[k] / total) * 100)}%）`;
      arcs += `<circle class="grow" style="--c:${C.toFixed(1)};--d:${(0.15 + i * 0.09).toFixed(2)}s" cx="110" cy="110" r="${R}" fill="none" stroke="url(#${gid}${k})" stroke-width="${sw}" stroke-dasharray="${Math.max(0.5, len - gap).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 110 110)" data-tip="${esc(tip)}"/>`;
      off += len;
    });
    const svg = `<svg class="donut" viewBox="0 0 220 220" role="img" aria-label="${esc(centerLabel)}：${segs.map((k) => `${labels[k]} ${dist[k]}`).join('、')}">
      <defs>${defs}</defs><circle cx="110" cy="110" r="${R}" fill="none" stroke="var(--line)" stroke-width="${sw}"/>${arcs}
      <text x="110" y="112" text-anchor="middle" font-size="42" font-weight="780" fill="var(--ink)" pointer-events="none" data-count>${total}</text>
      <text x="110" y="138" text-anchor="middle" font-size="12.5" fill="var(--muted)" pointer-events="none">${esc(centerLabel)}</text></svg>`;
    const legend = order.filter((k) => dist[k] > 0 || ['normal', 'low_handled', 'low_unhandled'].includes(k)).map((k) =>
      `<p><i style="background:${CAT_COLOR[k]}"></i>${esc(labels[k])} <b>${dist[k]}</b><small>${total ? Math.round((dist[k] / total) * 100) : 0}%</small></p>`).join('');
    return { svg, legend, total };
  }
  function trendChart(T, ser, W) {
    const dates = T.dates, n = dates.length;
    const H = W < 480 ? 250 : 340, L = 34, R = 18, top = 30, B = 40;
    const gid = `tg${++uid}`;
    const lines = [
      { key: 'normal', label: '流量正常集數', color: 'var(--ch-ok-2)', grad: [`${gid}n`, ...PAL.green] },
      { key: 'low', label: '流量偏低集數', color: 'var(--ch-bad-2)', area: true, grad: [`${gid}l`, ...PAL.bad] },
    ];
    const all = lines.flatMap((l) => ser[l.key]).filter((v) => v != null);
    const max = Math.max(4, Math.ceil(Math.max(0, ...all) / 2) * 2);
    const X = (i) => L + (i * (W - L - R)) / (n - 1), Y = (v) => top + (1 - v / max) * (H - top - B);
    let s = `<svg class="chart trend" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="${gid}t ${gid}d"><title id="${gid}t">近 10 天每日主節目判定走勢</title>
      <desc id="${gid}d">${dates.map((d, i) => `${md(d)}：${ser.normal[i] == null ? '資料中斷' : `正常 ${ser.normal[i]}、偏低 ${ser.low[i]}（未處理 ${ser.low_unhandled[i]}）`}`).join('；')}</desc>
      <defs><linearGradient id="${gid}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--ch-bad-2);stop-opacity:.16"/><stop offset=".6" style="stop-color:var(--ch-bad-2);stop-opacity:.05"/><stop offset="1" style="stop-color:var(--ch-bad-2);stop-opacity:0"/></linearGradient>
      ${lines.map((l) => lg(l.grad[0], l.grad[1], l.grad[2], false, [L, W - R])).join('')}</defs>`;
    for (let i = 0; i <= 4; i++) { const v = (max * i) / 4; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text x="${L - 8}" y="${f1(Y(v) + 4)}" text-anchor="end">${fmtN(v)}</text>`; }
    const colW2 = (W - L - R) / (n - 1);
    dates.forEach((d, i) => {
      if (ser.normal[i] == null) s += `<rect class="gap-band" x="${f1(X(i) - colW2 / 2.4)}" y="${top}" width="${f1(colW2 / 1.2)}" height="${H - top - B}" rx="10"/><text class="gap-txt" x="${f1(X(i))}" y="${f1(top + (H - top - B) / 2)}" text-anchor="middle">資料中斷</text>`;
    });
    // 懸停欄：整欄可觸發提示框（含當天全部數字）
    dates.forEach((d, i) => {
      const tip = ser.normal[i] == null ? `${md(d)}（${wd(d)}）：資料中斷` : `${md(d)}（${wd(d)}）${d === T.partial ? ' · 今日未完結' : ''}\n流量正常 ${ser.normal[i]} 集 · 偏低 ${ser.low[i]} 集\n已處理 ${ser.low_handled[i]} · 未處理 ${ser.low_unhandled[i]}${ser.avg_ratio && ser.avg_ratio[i] != null ? `\n平均比值 ${r2(ser.avg_ratio[i])}` : ''}`;
      s += `<rect class="hover-col" x="${f1(X(i) - colW2 / 2)}" y="${top}" width="${f1(colW2)}" height="${H - top - B}" rx="8" data-tip="${esc(tip)}"/>`;
    });
    const step = W < 480 ? 3 : 1;
    dates.forEach((d, i) => {
      if (i % step === 0 || i === n - 1) s += `<text x="${f1(X(i))}" y="${H - 18}" text-anchor="middle"${d === T.partial ? ' font-weight="700" fill="var(--ink)"' : ''}>${md(d)}</text>${d === T.partial ? `<text x="${f1(X(i))}" y="${H - 3}" text-anchor="middle" font-size="10.5">今日未完結</text>` : ''}`;
    });
    lines.forEach((l) => {
      segments(ser[l.key]).forEach((idx) => {
        const pts = idx.map((i) => [X(i), Y(ser[l.key][i])]);
        if (l.area && pts.length > 1) s += `<path class="fade-in" d="${smoothPath(pts)}L${f1(pts[pts.length - 1][0])},${f1(Y(0))}L${f1(pts[0][0])},${f1(Y(0))}Z" fill="url(#${gid}a)" pointer-events="none"/>`;
        if (pts.length > 1) s += `<path class="draw" pathLength="1" d="${smoothPath(pts)}" fill="none" stroke="url(#${l.grad[0]})" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>`;
      });
      ser[l.key].forEach((v, i) => {
        if (v == null) return;
        s += `<circle class="pt pop" style="--d:${(0.45 + i * 0.05).toFixed(2)}s" cx="${f1(X(i))}" cy="${f1(Y(v))}" r="4" fill="var(--surface)" stroke="${l.color}" stroke-width="2.2" data-tip="${esc(`${md(dates[i])} ${l.label}：${v}`)}"/>`;
      });
    });
    ser.low_unhandled.forEach((v, i) => {
      if (!v) return;
      const y = Y(ser.low[i]);
      const ly = Math.max(14, y - 26);
      s += `<g class="pop" style="--d:1s" pointer-events="none"><circle cx="${f1(X(i))}" cy="${f1(y)}" r="7.5" fill="none" stroke="var(--red)" stroke-width="2.2"/>
        <rect x="${f1(X(i) - 30)}" y="${f1(ly - 10)}" width="60" height="19" rx="9.5" fill="var(--bad-bg)" stroke="var(--ch-bad-1)"/>
        <text x="${f1(X(i))}" y="${f1(ly + 4)}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--bad-ink)">未處理 ${v}</text></g>`;
    });
    return s + '</svg>';
  }
  // 依人數高低給色階（0＝最高：深炭 … 4＝最低：柔灰）；同值同階
  function barLevels(items) {
    const vals = items.map((x) => x.v).filter((v) => v != null);
    const uniq = [...new Set(vals)].sort((a, b) => b - a);
    const n = uniq.length;
    // 最高一站獨佔最深階（0），其餘依名次分到 1–4 階
    return items.map((x) => { if (x.v == null) return null; const r = uniq.indexOf(x.v); return r === 0 ? 0 : n <= 2 ? 2 : 1 + Math.round(((r - 1) * 3) / (n - 2)); });
  }
  const barDefs = (gid, vertical, user) => [0, 1, 2, 3, 4].map((k) => lg(`${gid}L${k}`, `var(--bar-${k}a)`, `var(--bar-${k}b)`, vertical, user)).join('');
  // 最高一根的數字膠囊（深炭藍黑底、白字，深色數據徽章）
  const topPill = (cx, y, txt, size) => { const w = String(txt).length * (size * 0.62) + 16; return `<g class="fade-in" pointer-events="none"><rect x="${f1(cx - w / 2)}" y="${f1(y - size - 4)}" width="${f1(w)}" height="${size + 9}" rx="${(size + 9) / 2}" fill="var(--top-pill)"/><text class="val" data-on="rect" x="${f1(cx)}" y="${f1(y)}" text-anchor="middle" font-size="${size}" style="fill:var(--surface)">${txt}</text></g>`; };
  function vbarChart(items, W, title, desc) {
    const H = 300, L = 36, R = 8, top = 34, B = 40;
    const max = niceMax(Math.max(1, ...items.map((x) => Math.max(x.v || 0, x.v2 || 0))));
    const slot = (W - L - R) / items.length, bw = Math.min(34, slot * 0.56);
    const Y = (v) => top + (1 - v / max) * (H - top - B);
    const gid = `vb${++uid}`;
    const lv = barLevels(items);
    const topV = Math.max(...items.map((x) => (x.v == null ? -1 : x.v)));
    let s = `<svg class="chart bars" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="${gid}t ${gid}d"><title id="${gid}t">${esc(title)}</title><desc id="${gid}d">${esc(desc)}</desc>
      <defs>${barDefs(gid, true)}</defs>`;
    for (let i = 0; i <= 4; i++) { const v = (max * i) / 4; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text x="${L - 6}" y="${f1(Y(v) + 4)}" text-anchor="end" font-size="11">${fmtN(Math.round(v))}</text>`; }
    items.forEach((it, i) => {
      const cx = L + slot * (i + 0.5);
      const tip = `${it.label}：有效訂閱 ${it.v == null ? '資料中斷' : `${fmtN(it.v)} 人`}${it.v2 != null ? `\nAppstle 校準 ${fmtN(it.v2)} 人` : ''}`;
      if (it.v == null) { s += `<text class="gap-txt" x="${f1(cx)}" y="${f1(Y(0) - 8)}" text-anchor="middle">資料中斷</text>`; }
      else {
        const h = Math.max(it.v > 0 ? 3 : 0, Y(0) - Y(it.v));
        if (h > 0) {
          // 只圓上緣（底部平切），小數值也不會變成圓球
          const x0 = cx - bw / 2, x1 = cx + bw / 2, yb = Y(0), yt = yb - h, r = Math.min(bw / 2, h, 12);
          s += `<path class="bar bar-in" style="--d:${(0.1 + i * 0.05).toFixed(2)}s" d="M${f1(x0)},${f1(yb)}V${f1(yt + r)}Q${f1(x0)},${f1(yt)} ${f1(x0 + r)},${f1(yt)}H${f1(x1 - r)}Q${f1(x1)},${f1(yt)} ${f1(x1)},${f1(yt + r)}V${f1(yb)}Z" fill="url(#${gid}L${lv[i]})" data-tip="${esc(tip)}"/>`;
        }
        const topY = Math.min(Y(0) - h, it.v2 != null ? Y(it.v2) : Infinity);
        const fs = slot < 46 ? 12 : 14;
        s += it.v === topV && it.v > 0 ? topPill(cx, topY - 10, fmtN(it.v), fs)
          : `<text class="val fade-in" x="${f1(cx)}" y="${f1(topY - 8)}" text-anchor="middle" font-size="${fs}" pointer-events="none">${fmtN(it.v)}</text>`;
      }
      if (it.v2 != null) s += `<g class="fade-in" data-tip="${esc(tip)}"><line x1="${f1(cx - bw / 2 - 4)}" x2="${f1(cx + bw / 2 + 4)}" y1="${f1(Y(it.v2))}" y2="${f1(Y(it.v2))}" stroke="var(--charcoal)" stroke-width="4.6" stroke-linecap="round"/><line x1="${f1(cx - bw / 2 - 4)}" x2="${f1(cx + bw / 2 + 4)}" y1="${f1(Y(it.v2))}" y2="${f1(Y(it.v2))}" stroke="var(--warn-dot)" stroke-width="2.4" stroke-linecap="round"/></g>`;
      s += `<text class="lbl" x="${f1(cx)}" y="${H - 20}" text-anchor="middle" font-size="${slot < 52 ? 11 : 12}">${esc(it.label.length > 4 && slot < 60 ? it.label.slice(0, 4) : it.label)}</text>`;
    });
    return s + '</svg>';
  }
  function hbarChart(items, W, title, desc) {
    const labelW = 66, valW = 52, rowH = 30, top = 8, H = top + items.length * rowH + 4;
    const max = niceMax(Math.max(1, ...items.map((x) => Math.max(x.v || 0, x.v2 || 0))));
    const plotW = W - labelW - valW;
    const X = (v) => labelW + (v / max) * plotW;
    const gid = `hb${++uid}`;
    const lv = barLevels(items);
    const topV = Math.max(...items.map((x) => (x.v == null ? -1 : x.v)));
    let s = `<svg class="chart bars" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="${gid}t ${gid}d"><title id="${gid}t">${esc(title)}</title><desc id="${gid}d">${esc(desc)}</desc>
      <defs>${barDefs(gid, false, [labelW, W - valW])}</defs>`;
    items.forEach((it, i) => {
      const y0 = top + i * rowH;
      const tip = `${it.label}：有效訂閱 ${it.v == null ? '資料中斷' : `${fmtN(it.v)} 人`}${it.v2 != null ? `\nAppstle 校準 ${fmtN(it.v2)} 人` : ''}`;
      s += `<text class="lbl" x="${labelW - 8}" y="${y0 + 18}" text-anchor="end" font-size="12">${esc(it.label)}</text>`;
      s += `<rect x="${labelW}" y="${y0 + 7}" width="${plotW}" height="14" rx="7" fill="var(--soft)" data-tip="${esc(tip)}"/>`;
      if (it.v != null && it.v > 0) s += `<rect class="bar bar-x" style="--d:${(0.1 + i * 0.05).toFixed(2)}s" x="${labelW}" y="${y0 + 7}" width="${f1(Math.max(14, X(it.v) - labelW))}" height="14" rx="7" fill="url(#${gid}L${lv[i]})" data-tip="${esc(tip)}"/>`;
      if (it.v2 != null) s += `<g pointer-events="none"><line x1="${f1(X(it.v2))}" x2="${f1(X(it.v2))}" y1="${y0 + 3}" y2="${y0 + 25}" stroke="var(--charcoal)" stroke-width="4.6" stroke-linecap="round"/><line x1="${f1(X(it.v2))}" x2="${f1(X(it.v2))}" y1="${y0 + 3}" y2="${y0 + 25}" stroke="var(--warn-dot)" stroke-width="2.4" stroke-linecap="round"/></g>`;
      s += it.v != null && it.v === topV && it.v > 0 ? topPill(W - valW + 8 + (String(fmtN(it.v)).length * 8 + 16) / 2 - 8, y0 + 19, fmtN(it.v), 12)
        : `<text class="val" x="${W - valW + 8}" y="${y0 + 19}" font-size="13">${it.v != null ? fmtN(it.v) : '資料中斷'}</text>`;
    });
    return s + '</svg>';
  }
  function memberChart(M, W) {
    const items = M.sites.map((s) => ({ label: s.site, v: s.rows, v2: s.appstle_calib }));
    const title = '各站會員有效訂閱人數', desc = `各站去重後有效訂閱人數，${M.as_of_et} ET 快照；${items.map((x) => `${x.label} ${x.v == null ? '資料中斷' : x.v}`).join('、')}`;
    return W < 560 ? hbarChart(items, W, title, desc) : vbarChart(items, W, title, desc);
  }
  function lineChart(points, W, title, desc, unit = '人') {
    const H = W < 480 ? 200 : 240, L = 56, R = 16, T = 16, B = 30;
    if (!points.length) return '';
    const xs = points.map((p) => ms(p.date)), ys = points.map((p) => p.subscribers);
    let x0 = Math.min(...xs), x1 = Math.max(...xs);
    if (x0 === x1) { x0 -= 86400000; x1 += 86400000; }
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    const pad = Math.max(1, Math.round((y1 - y0) * 0.15)); y0 = Math.max(0, y0 - pad); y1 += pad;
    const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R), Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const gid = `ln${++uid}`;
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"><title>${esc(title)}</title><desc>${esc(desc)}</desc><defs>${lg(gid, ...PAL.main, false, [L, W - R])}</defs>`;
    for (let i = 0; i <= 3; i++) { const v = y0 + ((y1 - y0) * i) / 3; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${fmtN(Math.round(v))}</text>`; }
    const nLab = W < 480 ? 3 : 5;
    const step = Math.max(1, Math.ceil(points.length / nLab));
    points.forEach((p, i) => { if (i % step === 0 || i === points.length - 1) s += `<text x="${X(ms(p.date))}" y="${H - 8}" text-anchor="middle">${md(p.date)}</text>`; });
    let seg = [];
    const segs = [];
    points.forEach((p, i) => { if (i && ms(p.date) - ms(points[i - 1].date) > 86400000) { segs.push(seg); seg = []; } seg.push(p); });
    segs.push(seg);
    segs.forEach((sg) => { if (sg.length > 1) s += `<path class="line draw" pathLength="1" style="stroke:url(#${gid})" d="${smoothPath(sg.map((p) => [X(ms(p.date)), Y(p.subscribers)]))}"/>`; });
    points.forEach((p, i) => { s += `<circle class="pt pop" style="--d:${(0.4 + i * 0.03).toFixed(2)}s" cx="${X(ms(p.date)).toFixed(1)}" cy="${Y(p.subscribers).toFixed(1)}" r="4" fill="var(--surface)" stroke="var(--orange)" stroke-width="2.2" data-tip="${esc(`${p.date}：${fmtN(p.subscribers)} ${unit}`)}"/>`; });
    return s + `</svg>${y0 > 0 ? `<p class="note">縱軸自 ${fmtN(Math.round(y0))} 起</p>` : ''}`;
  }

  /* ---------- 統計（匯出程式算好的 10 天走勢、近 7 天分佈） ---------- */
  const stats = () => D.stats || null;
  const trendSer = () => { const t = stats() && stats().trend10; return t ? (S.ch ? t.by_channel[S.ch] : t.all) : null; };
  const distOf = () => { const t = stats() && stats().dist7; return t ? (S.ch ? t.by_channel[S.ch] : t.all) : null; };

  /* ---------- 總覽 ---------- */
  function viewOverview() {
    const t = today(), y = addDays(t, -1), d7 = addDays(t, -6), ws = weekStart(t);
    const chs = selChannels();
    const mon = chs.filter((c) => c.monitored);

    // KPI 1：監測中頻道
    const k1 = kpi('lime', 'grid', '監測中頻道', kv(fmtN(mon.length), `/ ${fmtN(chs.length)} 台`),
      `<span>${S.ch ? esc((chan(S.ch) || {}).manager || '') + ' 負責' : `${D.managers.length} 位經理`}</span><span>流量監測 ${esc(src('traffic').state)}</span>`);
    // KPI 2：今日已判定主節目
    const tally = { 正常: 0, 待觀察: 0, 異常: 0 };
    let judged = 0, waiting = 0;
    mon.forEach((c) => {
      const e = mainOn(c.key, t);
      if (e && e.verdict_state === '已判定' && e.official.ratio != null) { judged++; if (tally[e.official.verdict] != null) tally[e.official.verdict]++; }
      else if (e && e.verdict_state === '等待') waiting++;
    });
    const k2 = srcDown('traffic')
      ? kpi('gray', 'check', '今日已判定主節目', kstate(OUTAGE()), `<span>最後成功 ${esc(etTime(src('traffic').last_et) || '不明')}</span>`)
      : kpi('orchid', 'check', '今日已判定主節目', kv(fmtN(judged), `/ ${fmtN(mon.length)} 台`),
        `<span>正常 ${tally['正常']} · 待觀察 ${tally['待觀察']} · 偏低 ${tally['異常']}${waiting ? ` · 判定中 ${waiting}` : ''}</span>`);
    // KPI 3：會員有效訂閱（全站）
    const M = D.members;
    const k3 = M.state !== '正常' || M.total_rows == null
      ? kpi('gray', 'star', '會員有效訂閱', kstate(OUTAGE()), `<span>${esc(M.reason || '讀不到會員統計')}</span>`)
      : kpi('white', 'star', '會員有效訂閱', kv(fmtN(M.total_rows), '人'), `<span>${esc(md(M.as_of_et))} 快照 · ${M.sites.length} 站 · 全站合計</span>`);
    // KPI 4：近 7 天未處理流量異常（紅＝有異常；綠＝無；灰＝資料中斷）
    const unhandled = D.episodes.filter((e) => e.date >= d7 && (!S.ch || e.channel_key === S.ch) && needsAction(e));
    const k4 = srcDown('title_log') || srcDown('traffic')
      ? kpi('gray', 'alert', '近 7 天未處理異常', kstate(OUTAGE()), `<span>最後成功 ${esc(etTime(src('title_log').last_et) || '不明')} · 中斷期間不推定為未處理</span>`)
      : unhandled.length
        ? kpi('bad', 'alert', '近 7 天未處理異常', kv(fmtN(unhandled.length), '集'), `<span>${unhandled.slice(0, 2).map((e) => `${esc(chName(e.channel_key))} ${esc(md(e.date))}`).join('、')}${unhandled.length > 2 ? ' 等' : ''}</span>`)
        : kpi('good', 'check', '近 7 天未處理異常', kv('0', '集'), `<span>${md(d7)}–${md(t)} · 流量不好的單集都已處理</span>`);

    // 三環健康度 + 近期節目動態
    const SL = srcList();
    const okSrc = SL.filter((s) => s.state === '正常').length;
    const manual = SL.filter((s) => s.state === '人工投遞').length;
    const dist = distOf();
    const judged7 = dist ? dist.normal + dist.low_handled + dist.low_unhandled + dist.low_other : null;
    // 短號推廣中＝Echo 確認對照中 status=active 的頻道（不把已設未推廣算進覆蓋率）
    const smsMap = D.sms.shortcodes || [];
    const codes = chs.filter((c) => smsMap.some((x) => x.status === 'active' && x.channel_key === c.key)).length;
    const stbMix = standbyMix(S.ch);   // 已設未推廣：與推廣短號分頁同一口徑（關鍵詞數＝頻道＋總站共用）
    const recentEps = D.episodes.filter((e) => e.is_main && (!S.ch || e.channel_key === S.ch) && e.verdict_state === '已判定').slice(0, 4);
    const activity = recentEps.length ? recentEps.map((e) => `<article><span class="avatar" aria-hidden="true">${esc(chName(e.channel_key).slice(0, 1))}</span>
        <div class="a-main"><h4><button class="linkbtn" data-ep="${esc(e.id)}" style="color:var(--ink);text-decoration:none">${esc(chName(e.channel_key))}</button></h4><span class="na">${esc(mdhm(e.official.due_et || e.start_et))} ET 判定 ${packageBadge(e).replace(/<span class="na">[^<]*<\/span>/g, '')}</span></div>
        ${ratioOf(e) ? `<b class="a-val ratio ${ratioTone(e)}">${ratioOf(e)}</b>` : verdictBadge(e)}</article>`).join('')
      : '<p class="note">近期沒有已判定的主節目。</p>';
    const health = `<section class="card" aria-labelledby="ov-hl"><div class="card-head"><h3 class="card-title" id="ov-hl">${ib('grid')}工作台健康度</h3><span class="card-sub">資料來源、近 7 天流量、短號覆蓋</span></div>
        <div class="rings">${ring(okSrc, SL.length, 'ok', '來源正常', manual ? `${manual} 人工投遞` : '')}
          ${ring(dist ? dist.normal : null, judged7, 'ok', '7 日流量正常')}
          ${ring(codes, chs.length, 'brand', '短號推廣中', standbyRingText(stbMix), standbyRingTitle(stbMix), standbyRingHtml(stbMix))}</div>
        <h3 class="mini-h">近期主節目動態</h3><div class="activity">${activity}</div></section>`;

    // 10 天走勢
    const T = stats() && stats().trend10, ser = trendSer();
    let trend;
    if (!T || !ser || srcDown('traffic') && ser.normal.every((v) => v == null)) trend = `<section class="card"><div class="card-head"><h3 class="card-title">${ib('trend', 'orchid')}每日主節目判定走勢 ${OUTAGE()}</h3></div><p class="note">讀不到走勢資料，這裡不顯示 0。</p></section>`;
    else {
      const li = ser.normal.length - 1;
      trend = `<section class="card" aria-labelledby="ov-tr"><div class="card-head"><h3 class="card-title" id="ov-tr">${ib('trend', 'orchid')}每日主節目判定走勢 ${badge('近 10 天', 'manual')}</h3>
          <span class="card-sub">${md(T.dates[0])}–${md(T.dates[T.dates.length - 1])} · ${S.ch ? esc(chName(S.ch)) : esc(stats().scope)} · 單位：集${T.missing.length ? ` · ${T.missing.length} 天資料中斷` : ''}</span></div>
        <div class="legend"><span><i style="background:var(--g-green)"></i>流量正常集數</span><span><i style="background:var(--g-chart-line)"></i>流量偏低集數（比值 &lt; ${D.rules.low_ratio.toFixed(2)}）</span><span><i style="background:transparent;border:2px solid var(--red)"></i>當天有未處理</span></div>
        ${trendChart(T, ser, colW(0.68))}
        <div class="card-foot"><span>${md(T.partial)}：${ser.normal[li] == null ? '資料中斷' : `正常 <b>${ser.normal[li]}</b> 集 · 偏低 <b>${ser.low[li]}</b> 集（已處理 ${ser.low_handled[li]}）`}</span>${badge('今日尚未完結', 'muted')}</div>
        <p class="chart-note">已處理＝換標題、縮圖或 A/B 測試（或經理已填說明），不等於流量回升。缺資料的日期標「資料中斷」，不畫 0。</p></section>`;
    }

    // 各站會員柱狀圖
    let members;
    if (M.state !== '正常') members = `<section class="card"><div class="card-head"><h3 class="card-title">各站會員有效訂閱 ${OUTAGE()}</h3></div><p class="note">${esc(M.reason || '讀不到會員統計')}。這裡不顯示 0。</p></section>`;
    else members = `<section class="card" aria-labelledby="ov-mb"><div class="card-head"><h3 class="card-title" id="ov-mb">${ib('star', 'lime')}各站會員有效訂閱</h3>
        <span class="card-sub">${esc(mdhm(M.as_of_et))} ET 快照 · 全站合計 ${M.total_rows != null ? fmtN(M.total_rows) : '資料中斷'} 人 · 不隨頻道篩選</span></div>
      ${memberChart(M, colW(0.535))}
      <div class="legend"><span><i class="bar" style="background:var(--g-bar-ramp)"></i>有效訂閱（同站按電子郵件去重；色階依人數高低，最高一站加深色數字）</span><span><i class="bar" style="background:var(--warn-dot);height:4px;vertical-align:3px;box-shadow:0 0 0 1px var(--charcoal)"></i>Appstle 後台校準數</span></div></section>`;

    // 近 7 天集數分佈
    let donutCard;
    if (!dist) donutCard = `<section class="card"><div class="card-head"><h3 class="card-title">近 7 天主節目分佈 ${OUTAGE()}</h3></div><p class="note">讀不到分佈資料，這裡不顯示 0。</p></section>`;
    else {
      const DS = stats().dist7;
      const dn = donut(dist, DS.labels, DS.order, '主節目 / 集');
      const low = dist.low_handled + dist.low_unhandled + dist.low_other;
      donutCard = `<section class="card" aria-labelledby="ov-dn"><div class="card-head"><h3 class="card-title" id="ov-dn">${ib('check', 'lime')}近 7 天主節目集數分佈</h3>
          <span class="card-sub">${md(DS.from)}–${md(DS.to)} · ${S.ch ? esc(chName(S.ch)) : `${D.channels.length} 台頻道`}${DS.missing.length ? ` · ${DS.missing.length} 天資料中斷未計入` : ''}</span></div>
        <div class="donut-wrap">${dn.svg}<div class="donut-legend">${dn.legend}</div></div>
        <div class="card-foot"><span>偏低 ${low} 集，其中 ${dist.low_handled} 集已處理</span>${srcDown('title_log') ? OUTAGE() : dist.low_unhandled ? badge(`${dist.low_unhandled} 集仍待處理`, 'bad') : badge('無未處理', 'ok')}</div></section>`;
    }

    // 頻道表
    const groups = [...D.managers, '未定'];
    let rows = '';
    groups.forEach((m) => {
      const list = chs.filter((c) => (m === '未定' ? !D.managers.includes(c.manager) : c.manager === m));
      if (!list.length) return;
      rows += `<tr class="grp"><th colspan="8" scope="colgroup">${esc(m)} · ${list.length} 台</th></tr>`;
      list.forEach((c) => {
        const tp = rowsOf('topic', c.key).find((r) => r.date === tday());
        const topicCell = tp && tp.topic ? `<span class="cell-stack"><button class="linkbtn" data-gotab="topics" data-tch="${esc(c.key)}">${esc(tp.topic)}</button>${stMini(tp)}</span>`
          : tp ? `<span class="na">未填選題</span>${stMini(tp)}` : fOn('topic') ? '<span class="na">尚無紀錄</span>' : noRec();
        const commCell = tp ? `<span class="cell-stack">${commBadge(tp)}</span>`
          : c.comm_default ? badge(c.comm_default, 'muted') : fOn('topic') ? badge('未溝通', 'warn') : noRec();
        let yCell, lowCell;
        if (!c.monitored) { yCell = '<span class="na">尚未納入流量監測</span>'; lowCell = '<span class="na">未納入</span>'; }
        else {
          const e = mainOn(c.key, y);
          if (e) yCell = `<span class="cell-stack">${ratioOf(e) ? `<button class="linkbtn ratio ${ratioTone(e)}" data-ep="${esc(e.id)}">${ratioOf(e)}</button>` : `<button class="linkbtn" data-ep="${esc(e.id)}">查看單集</button>`}${verdictBadge(e)}</span>`;
          else { const s = slotOn(c.key, y); yCell = s ? `<span class="na">${esc(s.state)}</span>` : OUTAGE(); }
          const n = D.episodes.filter((x) => x.channel_key === c.key && x.date >= d7 && needsAction(x)).length;
          lowCell = srcDown('title_log') ? OUTAGE() : (n ? `<button class="linkbtn num" data-goch="${esc(c.key)}" style="color:var(--bad);font-weight:700">${n}</button>` : '<span class="num">0</span>');
        }
        rows += `<tr${tp ? rowCls(tp) : ''} data-ch-row="${esc(c.key)}"><th scope="row"><button class="linkbtn" data-goch="${esc(c.key)}">${esc(c.name)}</button></th>
          <td class="t">${topicCell}</td><td>${commCell}</td><td>${yCell}</td><td class="n">${lowCell}</td>
          <td class="n">${formCount('host', c.key, (r) => (r.date || '') >= ws, 'weekly')}</td>
          <td class="n">${formCount('promo', c.key, (r) => (r.date || '') >= ws && !/短號/.test(r.target || ''), 'membership')}</td>
          <td class="n">${formCount('promo', c.key, (r) => (r.date || '') >= ws && /短號/.test(r.target || ''), 'sms')}</td></tr>`;
      });
    });
    const table = `<table class="w960"><caption class="sr">各頻道今日概況</caption><thead><tr>
      <th scope="col">頻道</th><th scope="col">今日選題</th><th scope="col">溝通</th><th scope="col">昨日主節目比值（${md(y)}）</th>
      <th scope="col" class="n">近 7 天未處理異常</th><th scope="col" class="n">本週主持人回饋</th><th scope="col" class="n">本週會員推廣</th><th scope="col" class="n">本週短號推廣</th></tr></thead><tbody>${rows}</tbody></table>`;

    return `${secHead(`<span id="ov-h">${+t.slice(5, 7)} 月 ${+t.slice(8, 10)} 日（${wd(t)}）總覽</span>`, `${scopeLabel()} · ${D.managers.length} 位經理 · 今日與昨日以美東日期判定；週為週一至週日（ET）`)}
      ${kpiRow([k1, k2, k3, k4])}
      <div class="grid-mid">${health}${trend}</div>
      <div class="grid-sup">${members}${donutCard}</div>
      <section class="card" aria-labelledby="ov-rules"><div class="card-head"><h3 class="card-title" id="ov-rules">${ib('clock')}判定規則</h3><span class="card-sub">流量比值＝判定時觀看數 ÷ 同頻道近期節目同時點中位數；比值 &lt; ${D.rules.low_ratio.toFixed(2)} 為流量不好</span></div>${rulesStrip()}</section>
      <section class="card table-card" aria-labelledby="ov-t"><div class="card-head"><h3 class="card-title" id="ov-t">${ib('list', 'orchid')}各頻道今日概況</h3><span class="card-sub">依經理分組 · 點頻道名看該台單集；點比值開單集詳情</span></div>
        ${tableWrap('各頻道今日概況表', table, true)}</section>
      <section class="stack" aria-labelledby="ov-f"><div class="card-head" style="margin:0"><h3 class="card-title" id="ov-f">${ib('pen', 'orange')}快速入口 · 四張頁內填寫表單 ${syncBadge()}</h3><span class="card-sub">點一下直接切到對應分頁、捲到填寫卡；${esc(modeInfo().line)}</span></div>
        <div class="grid-forms">${Object.keys(QUICK).map(quickCard).join('')}</div></section>`;
  }

  /* ---------- 1. 選題溝通 ---------- */
  function viewTopics() {
    const t = today();
    const T = D.topics;
    const chs = selChannels();
    const tsrc = src('topics');
    const items = T.latest_date ? T.groups.reduce((s, g) => s + g.items.length, 0) : 0;
    // 最新一份來自網盤＝自動同步；否則照實說是人工放入（網盤失敗時另註明）
    const viaDrive = T.latest_source === 'drive';
    const putWord = viaDrive ? '同步' : '放入';
    const srcNote = viaDrive ? '每日選題由慧敏整理，已從網盤自動同步'
      : T.sync.auto_state === '同步失敗' ? '每日選題由慧敏整理；網盤同步失敗，暫用人工放入' : '每日選題由慧敏整理，目前人工放入';
    const kpis = T.latest_date
      ? [kpi('lime', 'list', '今日選題群組', kv(fmtN(T.groups.length), '組'), `<span>${esc(md(T.latest_date))}（${wd(T.latest_date)}）· ${esc(tsrc.state)}</span>`),
        kpi('orchid', 'report', '新聞則數', kv(fmtN(items), '則'), `<span>${T.last_update_et ? `${putWord} ${esc(etTime(T.last_update_et))}` : `${putWord}時間不明`}</span>`),
        // 選題按時送達（最新一份在期限內）＝正常→白卡深綠數字；沒按時更新＝需留意→白卡深橙數字＋暖橘圖示
        T.state === '正常'
          ? kpi('good', 'cal', '近 7 天收到選題', kv(fmtN(T.history.length), '天'), `<span>最新一份按時送達 · ${T.history.map((h) => md(h.date)).join('、')}</span>`)
          : kpi('warn', 'cal', '近 7 天收到選題', kv(fmtN(T.history.length), '天'), `<span>選題沒有按時更新，需留意 · 最新 ${esc(md(T.latest_date))}</span>`)]
      : [kpi('soft', 'list', '今日選題', kstate(badge('待同步', 'pending')), `<span>${esc(T.reason || '')}</span>`)];
    kpis.push(countKpi('topic', 'chat', '今日選題溝通紀錄', rowsOf('topic', S.ch).filter((r) => r.date === tday()).length));
    let netCard;
    if (T.latest_date) {
      const stale = T.state !== '正常';
      netCard = `<section class="card" aria-labelledby="tp-h"><div class="card-head">
          <h3 class="card-title" id="tp-h">${ib('list')}網盤選題 · ${esc(md(T.latest_date))}（${wd(T.latest_date)}）${srcBadge(tsrc.state)}</h3>
          <span class="card-sub">${T.groups.length} 個選題群組 · ${items} 則新聞${T.last_update_et ? ` · ${putWord} ${esc(etTime(T.last_update_et))}` : ''} · ${srcNote}</span></div>
        ${stale ? `<p class="alert warn" style="margin-bottom:12px">${esc(T.reason)}。以下為最後一份（${esc(T.latest_date)}）。</p>` : ''}
        <div class="topic-groups">${T.groups.map((g, i) => `<div class="tg"><div class="tg-h"><span><span class="tg-n">${i + 1}</span>選題群組 ${i + 1}</span><span>${g.items.length} 則</span></div><ol>
          ${g.items.map((it) => `<li>${it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">${esc(it.title)}</a><span class="dom">${esc(domain(it.url))}</span>` : `${esc(it.title)}<span class="dom">未附連結</span>`}${it.note ? `<span class="tnote">${esc(it.note.length > 90 ? it.note.slice(0, 90) + '…' : it.note)}</span>` : ''}</li>`).join('')}
          </ol></div>`).join('')}</div>
        ${T.history.length > 1 ? `<div class="chips" style="margin-top:16px"><span class="note">近期收到：</span>${T.history.map((h) => badge(`${md(h.date)} · ${h.groups} 群組 ${h.items} 則`, h.date === T.latest_date ? 'manual' : 'muted')).join('')}</div>` : ''}
      </section>`;
    } else {
      netCard = pendingCard('網盤選題', esc(T.reason || '還沒有收到每日選題。'), [], '待同步');
    }
    const td = tday();
    const rows = chs.map((c) => {
      const tp = rowsOf('topic', c.key).find((r) => r.date === td);
      const topic = tp ? `${tp.topic ? esc(tp.topic) : '<span class="na">未填選題</span>'}${tp.note ? `<div class="na">${esc(tp.note)}</div>` : ''}${stMini(tp) ? `<div class="cell-stack">${stMini(tp)}</div>` : ''}` : fOn('topic') ? '<span class="na">尚無紀錄</span>' : noRec();
      const comm = tp ? `<span class="cell-stack">${commBadge(tp)}</span>` : c.comm_default ? badge(c.comm_default, 'muted') : fOn('topic') ? badge('未溝通', 'warn') : noRec();
      let ratio = '<span class="na">尚未納入流量監測</span>';
      if (c.monitored) {
        const e = mainOn(c.key, t);
        if (e) ratio = `<span class="cell-stack">${ratioOf(e) ? `<button class="linkbtn ratio ${ratioTone(e)}" data-ep="${esc(e.id)}">${ratioOf(e)}</button>` : ''}${verdictBadge(e)}<span class="na">${esc(e.rule)}</span></span>`;
        else { const s = slotOn(c.key, t); ratio = s ? `<span class="na">${esc(s.state)}</span>` : (srcDown('traffic') ? OUTAGE() : '<span class="na">還沒發佈</span>'); }
      }
      return `<tr${tp ? rowCls(tp) : ''} data-ch-row="${esc(c.key)}"><td class="d">${md(td)}</td><th scope="row">${esc(c.name)}</th><td class="t">${topic}</td><td>${comm}</td><td>${ratio}</td><td>${badge('待串接', 'pending')}</td><td>${badge('待串接', 'pending')}</td></tr>`;
    }).join('');
    const table = `<table class="w960"><thead><tr><th scope="col">日期</th><th scope="col">頻道</th><th scope="col">今日選題</th><th scope="col">溝通結果／方式</th><th scope="col">發佈後 2 小時比值</th><th scope="col">7 天比值</th><th scope="col">題材判定</th></tr></thead><tbody>${rows}</tbody></table>`;
    const syncNeeds = T.needs || [];
    return `${secHead('<span id="sec-topics">選題溝通</span>', `${scopeLabel()} · 慧敏每日選題、經理與主持人的選題溝通、題材成效`, goFormBtn('topic'))}
        ${kpiRow(kpis)}
        ${topicCard()}
        <section class="card table-card" id="tbl-topics"><div class="card-head"><h3 class="card-title">${ib('chat', 'orchid')}今日選題與溝通 ${formStateBadge('topic')}</h3><span class="card-sub">比值依判定規則：直播與首播下播後 1 小時判定；錄播發佈後 2 小時判定</span></div>
          ${tableWrap('今日選題與溝通表', table, true)}</section>
        ${netCard}
        <div class="grid-2">
          ${pendingCard('題材成效', '題材分類與 7 天／28 天比值、複查結果接上後，這裡用橫條比較同口徑題材（方向參考，附樣本數）。', ['題材分類方式（由誰標、標在哪裡）', '7 天／28 天比值的來源與更新時間'])}
          ${T.sync.auto_state === '正常'
    ? `<section class="card"><div class="card-head"><h3 class="card-title">網盤選題同步</h3>${badge('自動同步', 'ok')}</div>
      <p class="note">${esc(T.sync.auto_note)}。每天更新時讀取最近一週的選題文件，同一天以網盤為準；網盤讀不到時改用人工放入的選題，健康狀態會照實標示。</p>${syncNeeds.length ? `<p class="needs-h">待確認事項</p><ul class="needs">${syncNeeds.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>`
    : pendingCard('網盤選題同步', `選題清單自動同步後，這裡會自動更新每天的建議題目。現階段：${esc(T.sync.auto_note)}。`, syncNeeds, T.sync.auto_state)}
        </div>`;
  }

  /* ---------- 2. 換標題縮圖 ---------- */
  const thumbChanges = (e) => ((e.package && e.package.timeline) || []).filter((x) => x.kind === 'thumb');
  const titleChanges = (e) => ((e.package && e.package.timeline) || []).filter((x) => x.kind === 'title');
  const hasAB = (e) => !!(e.package && e.package.ab && e.package.ab.variants && e.package.ab.variants.length);
  function thumbCell(e) {
    const v = vidOf(e);
    if (!v) return '<span class="thumb-none">無縮圖</span>';
    const n = thumbChanges(e).length;
    const tag = n ? `<span class="thumb-tag t-changed">已換縮圖${n > 1 ? ` ×${n}` : ''}</span>` : hasAB(e) ? '<span class="thumb-tag t-ab">A/B</span>' : '';
    return `<button type="button" class="thumb" data-lb="${esc(v)}" aria-label="放大縮圖：${esc(e.title)}${n ? `（已換縮圖 ${n} 次）` : ''}">
      <img src="${esc(thumbUrl(v))}" alt="" loading="lazy" decoding="async" width="320" height="180" data-thumb><span class="thumb-fb">縮圖無法載入</span>${tag}</button>`;
  }
  function pkTags(e) {
    const pk = e.package || {};
    if (pk.before_log || !pk.reads) return '';
    const th = thumbChanges(e), ti = titleChanges(e), out = [];
    if (th.length) out.push(badge(`已換縮圖 ${th.length} 次 · 最近 ${mdhm(th[th.length - 1].t)}`, 'ok'));
    else out.push(badge('縮圖未換', 'muted'));
    if (ti.length) out.push(badge(`已換標題 ${ti.length} 次`, 'ok'));
    if (hasAB(e)) out.push(badge(pk.ab.status === '測試中' ? 'A/B 測試中' : 'A/B 測試', 'info'));
    return `<div class="pk-tags">${out.join('')}</div>`;
  }
  function viewPackaging() {
    const t = today(), d7 = addDays(t, -6);
    const all = epsOf(S.ch);
    const lists = {
      todo: all.filter((e) => e.date >= d7 && needsAction(e)),
      low: all.filter((e) => e.detect && e.detect.low),
      all: all.slice(0, 200),
    };
    // KPI：近 7 天全部單集
    const low7 = all.filter((e) => e.date >= d7 && e.detect && e.detect.low);
    const handled7 = low7.filter(isHandled);
    const tim = low7.map((e) => e.detect.timely && e.detect.timely.state).filter((x) => ['及時', '較晚', '未見處理'].includes(x));
    const onTime = tim.filter((x) => x === '及時').length;
    const tlDown = srcDown('title_log');
    const kpis = [
      kpi('warn', 'trend', '近 7 天流量不好', kv(fmtN(low7.length), '集'), `<span>${md(d7)}–${md(t)} · 全部單集 · 比值 &lt; ${D.rules.low_ratio.toFixed(2)}</span>`),
      tlDown ? kpi('gray', 'img', '已換包裝或 A/B', kstate(OUTAGE()), '<span>中斷期間不推定</span>')
        : kpi('lime', 'img', '已換包裝或 A/B', kv(fmtN(handled7.length), `/ ${fmtN(low7.length)} 集`), `<span>處理率 ${low7.length ? pct(handled7.length, low7.length) + '%' : '—'}（含經理說明）</span>`),
      tlDown ? kpi('gray', 'alert', '需處理（未見更換）', kstate(OUTAGE()), '<span>恢復後重新計算</span>')
        : lists.todo.length ? kpi('bad', 'alert', '需處理（未見更換）', kv(fmtN(lists.todo.length), '集'), '<span>流量不好且未見換包裝、A/B 或說明</span>')
          : kpi('good', 'check', '需處理（未見更換）', kv('0', '集'), '<span>近 7 天都已處理</span>'),
      tim.length ? kpi('orchid', 'clock', '2 小時內及時處理', kv(`${pct(onTime, tim.length)}%`), `<span>${onTime} / ${tim.length} 集已過檢查點</span>`)
        : kpi('soft', 'clock', '2 小時內及時處理', kstate(badge('尚無已過檢查點的單集', 'muted')), ''),
    ];
    const list = lists[S.pf] || lists.todo;
    const seg = `<div class="seg" role="group" aria-label="單集篩選">${IND('seg-ind')}${[['todo', `需處理（近 7 天）${lists.todo.length}`], ['low', `流量不好 ${lists.low.length}`], ['all', `全部單集 ${all.length}`]].map(([k, n]) => `<button type="button" data-pf="${k}" aria-pressed="${S.pf === k}">${n}</button>`).join('')}</div>`;
    let body;
    if (tlDown && S.pf === 'todo') body = `<div class="card"><h3 class="card-title">${OUTAGE()} 標題縮圖紀錄中斷</h3><p class="note">中斷期間不推定「未換」，恢復後重新計算。</p></div>`;
    else if (!list.length) body = `<div class="card"><h3 class="card-title">${S.pf === 'todo' ? '沒有需要處理的單集' : '沒有符合條件的單集'}</h3><p class="note">${S.pf === 'todo' ? '近 7 天流量不好的單集都已看到換標題縮圖、A/B 測試或經理說明。' : '換個篩選或頻道看看。'}</p>${S.pf !== 'all' ? '<div style="margin-top:12px"><button class="btn secondary" data-pf="all">看全部單集</button></div>' : ''}</div>`;
    else {
      const rows = list.map((e) => {
        const d = e.detect || {};
        const said = saidFor(e);
        const saidCell = `<div class="said">${said.length ? said.slice(0, 2).map((r) => `<span class="cell-stack">${(r.action || '已說明').split('、').map((a) => badge(a, 'ok')).join('')}${stMini(r)}</span>${r.reason ? `<span class="na">${esc(r.reason)}</span>` : ''}`).join('')
          : (d.low ? (fOn('packaging') ? '<span class="na">還沒填</span>' : noRec()) : '<span class="na">—</span>')}
          <button type="button" class="mini-btn" data-fill-pk="${esc(e.id)}" aria-label="填說明：${esc(short(e.title, 40))}">${icon('pen')}填說明</button></div>`;
        const tl = d.timely ? `<span class="cell-stack">${timelyBadge(d.timely)}${d.timely.check_et ? `<span class="na">檢查點 ${esc(mdhm(d.timely.check_et))}</span>` : ''}</span>`
          : (e.verdict_state === '已判定' ? '<span class="na">不需處理</span>' : '<span class="na">判定後才檢查</span>');
        return `<tr${said.length ? rowCls(said[0]) : ''}><td class="thumb-cell">${thumbCell(e)}</td><td class="d num">${esc(mdhm(e.start_et))}</td><td class="nw">${esc(chName(e.channel_key))}</td>
          <td class="t wide"><button class="linkbtn" data-ep="${esc(e.id)}">${esc(e.title.length > 70 ? e.title.slice(0, 70) + '…' : e.title)}</button><div class="na">${esc(e.series)}</div>${pkTags(e)}</td>
          <td>${esc(e.form)}<div class="na">${esc(e.rule)}判定</div></td>
          <td class="n">${ratioOf(e) ? `<span class="ratio ${ratioTone(e)}">${ratioOf(e)}</span>` : '<span class="na">—</span>'}</td><td>${verdictBadge(e)}</td>
          <td>${tl}</td><td><span class="cell-stack">${packageBadge(e)}</span></td><td>${saidCell}</td></tr>`;
      }).join('');
      body = `<section class="card table-card">${tableWrap('單集清單', `<table class="w1100"><thead><tr><th scope="col">縮圖</th><th scope="col">發佈（ET）</th><th scope="col">頻道</th><th scope="col">節目</th><th scope="col">形式・規則</th><th scope="col" class="n">比值</th><th scope="col">流量判定</th><th scope="col">2 小時檢查點</th><th scope="col">包裝狀態</th><th scope="col">經理說明</th></tr></thead><tbody>${rows}</tbody></table>`, true)}</section>`;
    }
    return `${secHead('<span id="sec-pk">換標題縮圖</span>', `${scopeLabel()} · 近 ${D.rules.days} 天單集 · 標題縮圖每 30 分鐘讀一次，更換時間精度約 30 分鐘`, goFormBtn('packaging'))}
        ${kpiRow(kpis)}
        ${packagingCard()}
        <section class="card">${rulesStrip()}</section>
        <div class="sec-head" style="align-items:center">${seg}<span class="note">包裝紀錄自 ${esc(md(D.rules.package_log_since))} 起；縮圖變化以公開縮圖推定 · 點縮圖看大圖</span></div>
        ${body}
        <div class="grid-2">
          ${pendingCard('原因與建議', '依同類型週基準把原因分為點擊率偏低、展示量偏低、兩者偏低、其他，並附當日與隔天報告的建議改法。', ['同類型週基準（點擊率、展示量）的來源與口徑', '建議改法的來源報告與更新時間'])}
          ${pendingCard('歷史參考 · 12 月起新版縮圖點擊率表', '換前／換後的點擊率、展示量以同口徑並排比較，標明單位與觀察窗。', ['點擊率表的來源與欄位', '可公開的欄位範圍'])}
        </div>`;
  }

  /* ---------- 3. 改善「週報太慢」流程 ---------- */
  // 採用後流量變化：同頻道主節目，採用日前 7 天 vs 起 7 天的已判定比值平均（樣本不足的集不算）
  function adoptEffect(r) {
    if (!/^(已?採用|部分)/.test(r.adopted || '') || !/^\d{4}-\d\d-\d\d$/.test(r.adopted_from || '') || !r.channel_key) return '<span class="na">採用後才比較</span>';
    if (srcDown('traffic')) return OUTAGE();
    const f = r.adopted_from;
    const pick = (lo, hi) => D.episodes.filter((e) => e.channel_key === r.channel_key && e.is_main && !e.thin && e.date >= lo && e.date <= hi && ratioOf(e)).map((e) => e.official.ratio);
    const before = pick(addDays(f, -7), addDays(f, -1)), after = pick(f, addDays(f, 6));
    if (!before.length || !after.length) return `<span class="na">集數不足（前 ${before.length} 集／後 ${after.length} 集）</span>`;
    const avg = (a) => r2(a.reduce((s, x) => s + x, 0) / a.length);
    return `<span class="cell-stack"><span class="num">比值 ${avg(before)} → ${avg(after)}</span><span class="na">前 7 天 ${before.length} 集／後 ${after.length} 集 · 集數少，僅供參考；點擊率比對待串接</span></span>`;
  }
  function viewWeekly() {
    const t = today(), ws = weekStart(t), lw0 = addDays(ws, -7), lw1 = addDays(ws, -1);
    const eps = D.episodes.filter((e) => e.is_main && e.date >= lw0 && e.date <= lw1 && (!S.ch || e.channel_key === S.ch) && ratioOf(e))
      .sort((a, b) => b.official.ratio - a.official.ratio);
    const top = eps.slice(0, 2), bottom = eps.length > 2 ? eps.slice(-2).reverse() : [];
    const nNorm = eps.filter((e) => e.official.verdict === '正常').length;
    const avg = eps.length ? r2(eps.reduce((s, e) => s + e.official.ratio, 0) / eps.length) : null;
    const trDown = srcDown('traffic') && !eps.length;
    const kpis = [
      trDown ? kpi('gray', 'cal', '上週已判定主節目', kstate(OUTAGE()), '') : kpi('orchid', 'cal', '上週已判定主節目', kv(fmtN(eps.length), '集'), `<span>${md(lw0)}–${md(lw1)} · ${scopeLabel()}</span>`),
      // 平均比值依判定規則分級上色：≥ 流量不好門檻＝流量正常（青檸綠重點卡）、0.70 至門檻＝待觀察（暖橙）、< 0.70＝偏低（紅）
      trDown || avg == null ? kpi('soft', 'trend', '上週平均比值', kstate(trDown ? OUTAGE() : badge('沒有可比較的集數', 'muted')), '') : (() => {
        const a = +avg, band = a >= D.rules.low_ratio ? ['lime', '流量正常'] : a >= 0.7 ? ['warn', '待觀察'] : ['bad', '流量偏低'];
        return kpi(band[0], 'trend', '上週平均比值', kv(avg), `<span>${band[1]}（判定規則分級）· 最高 ${r2(eps[0].official.ratio)} · 最低 ${r2(eps[eps.length - 1].official.ratio)}</span>`);
      })(),
      trDown ? kpi('gray', 'check', '上週流量正常', kstate(OUTAGE()), '') : kpi('white', 'check', '上週流量正常', kv(fmtN(nNorm), `/ ${fmtN(eps.length)} 集`), `<span>正常率 ${eps.length ? pct(nNorm, eps.length) + '%' : '—'}（集數組成）</span>`),
      kpi('soft', 'report', '週報（簡版／詳細版）', kstate(badge('待串接', 'pending')), `<span>${esc(D.weekly.reports.map((r) => r.schedule).join('、'))}</span>`),
    ];
    const epCard = (e) => `<article class="ep-card"><div class="m">${esc(chName(e.channel_key))} · ${esc(md(e.date))}（${wd(e.date)}）· ${esc(e.form)} · ${esc(e.rule)}判定</div>
      <button class="linkbtn t" data-ep="${esc(e.id)}">${esc(e.title.length > 80 ? e.title.slice(0, 80) + '…' : e.title)}</button>
      <div class="cell-stack"><span class="ratio ${ratioTone(e)}">${ratioOf(e)}</span>${verdictBadge(e)}${e.recheck && e.recheck.done && e.recheck.ratio != null ? `<span class="na">複查 ${r2(e.recheck.ratio)}</span>` : ''}</div>
      <div class="cell-stack"><span class="na">原因摘要</span>${badge('待串接', 'pending')}</div></article>`;
    const reports = D.weekly.reports.map((r) => `<article class="card pending"><div class="card-head"><h3 class="card-title">${esc(r.label)}</h3>${badge(r.state, r.state === '資料中斷' ? 'outage' : 'pending')}</div>
      <p class="note">出刊時間 ${esc(r.schedule)} · 統計區間 ${esc(md(lw0))}–${esc(md(lw1))}（週一至週日）。週報來源接上後顯示實際更新時間與連結。</p></article>`).join('');
    let picks;
    if (trDown) picks = `<div class="card">${OUTAGE()} <span class="note">讀不到上週流量資料。</span></div>`;
    else if (!eps.length) picks = '<div class="card"><h3 class="card-title">上週沒有可比較的主節目</h3><p class="note">這段期間尚無已判定的主節目比值。</p></div>';
    else picks = `<div class="grid-2"><section class="card pick-hi"><div class="card-head"><h3 class="card-title">${ib('trend')}上週比值最高 2 集</h3></div><div class="ep-cards">${top.map(epCard).join('')}</div></section>
      <section class="card pick-lo"><div class="card-head"><h3 class="card-title">${ib('list', 'bad')}上週比值最低 2 集</h3></div>${bottom.length ? `<div class="ep-cards">${bottom.map(epCard).join('')}</div>` : '<p class="note">集數不足，只列出最高的集數。</p>'}</section></div>
      ${eps.length < 4 ? '<p class="note">樣本不足，依可用集數展示。</p>' : ''}`;
    let host;
    if (fOn('host')) {
      const rows = rowsOf('host', S.ch);
      host = rows.length ? `<section class="card table-card" id="tbl-host">${tableWrap('主持人回饋閉環表', `<table class="w960"><thead><tr><th scope="col">日期</th><th scope="col">頻道</th><th scope="col">集數</th><th scope="col">溝通方式</th><th scope="col">回饋摘要</th><th scope="col">反應</th><th scope="col">下一步</th><th scope="col">採用狀態／起始日</th><th scope="col">採用後流量變化</th></tr></thead><tbody>${rows.map((r) => `<tr${rowCls(r)}>
          <td class="d">${esc(md(r.date))}</td><td class="nw">${esc(r.channel)}${stMini(r) ? `<div class="cell-stack">${stMini(r)}</div>` : ''}</td><td class="t">${esc(r.episodes) || '<span class="na">未填</span>'}</td><td>${esc(r.method)}</td><td class="t">${esc(r.said)}</td>
          <td>${badge(r.reaction || '未填', REACT_TONE[r.reaction] || 'muted')}</td><td class="t">${esc(r.next) || '<span class="na">未填</span>'}</td>
          <td>${esc(r.adopted || '尚未決定')}${r.adopted_from ? `<div class="na">${esc(md(r.adopted_from))} 起</div>` : ''}</td><td>${adoptEffect(r)}</td></tr>`).join('')}</tbody></table>`)}</section>`
        : '<div class="card"><h3 class="card-title">這段期間尚無紀錄</h3><p class="note">跟主持人聊過就在上方記一筆。</p></div>';
    } else host = syncPlaceholder('主持人回饋閉環');
    return `${secHead('<span id="sec-wk">改善「週報太慢」流程</span>', `${scopeLabel()} · ${esc(D.weekly.period)}`, goFormBtn('host'))}
        ${kpiRow(kpis)}
        <div class="grid-2">${reports}</div>
        <section class="stack"><div class="card-head" style="margin:0"><h3 class="card-title">${ib('report')}本週回饋：上週（${md(lw0)}–${md(lw1)}）主節目比值最高／最低</h3><span class="card-sub">${S.ch ? '' : '全部頻道合併排序；上方選頻道可看單台。'}週一用當時可用數據開始回饋，7 天值到齊後補上</span></div>${picks}</section>
        <section class="stack"><div class="card-head" style="margin:0"><h3 class="card-title">${ib('users', 'orchid')}主持人回饋閉環 ${formStateBadge('host')}</h3><span class="card-sub">上方直接記一筆，送出後下方紀錄表即時更新</span></div>${hostCard()}${host}</section>`;
  }

  /* ---------- 4. 推廣會員與會員節目 ---------- */
  function promoTable(pred, label, sms) {
    const rows = rowsOf('promo', S.ch).filter(pred);
    if (!rows.length) return '<div class="card"><h3 class="card-title">這段期間尚無紀錄</h3><p class="note">做了推廣就在上方記一筆。</p></div>';
    const linkCell = (r) => (r.link ? `<a class="ext" href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">開啟<span class="sr">（另開分頁）</span></a>` : '<span class="na">沒附</span>');
    const chCell = (r) => `${esc(r.channel)}${stMini(r) ? `<div class="cell-stack">${stMini(r)}</div>` : ''}`;
    if (sms) {
      const post = (r) => (/社區貼文/.test(r.items || '') ? badge('有', 'ok') : '<span class="na">未記錄</span>');
      const mat = (r) => { const m = (r.items || '').split('、').filter((x) => SMS_MATERIAL.includes(x)); if (r.material) m.push(r.material); return m.length ? esc(m.join('、')) : '<span class="na">未填</span>'; };
      return `<section class="card table-card" id="tbl-promo-sms">${tableWrap(label, `<table class="w960"><thead><tr><th scope="col">日期（ET）</th><th scope="col">頻道</th><th scope="col">推廣項目</th><th scope="col">YouTube 社區貼文</th><th scope="col">畫面素材</th><th scope="col">公開連結</th><th scope="col">備註</th></tr></thead><tbody>${rows.map((r) => `<tr${rowCls(r)}>
        <td class="d">${esc(md(r.date))}</td><td class="nw">${chCell(r)}</td><td class="t">${esc(r.items)}</td><td>${post(r)}</td><td>${mat(r)}</td><td>${linkCell(r)}</td><td class="t">${esc(r.note) || '<span class="na">—</span>'}</td></tr>`).join('')}</tbody></table>`)}</section>`;
    }
    return `<section class="card table-card" id="tbl-promo">${tableWrap(label, `<table class="w960"><thead><tr><th scope="col">日期（ET）</th><th scope="col">頻道</th><th scope="col">對象</th><th scope="col">推廣項目</th><th scope="col">公開連結</th><th scope="col">備註</th></tr></thead><tbody>${rows.map((r) => `<tr${rowCls(r)}>
      <td class="d">${esc(md(r.date))}</td><td class="nw">${chCell(r)}</td><td>${badge(r.target || '未填', 'manual')}</td><td class="t">${esc(r.items)}</td>
      <td>${linkCell(r)}</td><td class="t">${esc(r.note) || '<span class="na">—</span>'}</td></tr>`).join('')}</tbody></table>`)}</section>`;
  }
  function viewMembership() {
    const M = D.members;
    const ok = M.state === '正常';
    const sum = (k) => (ok && M.sites.length && M.sites.every((s) => s.by_type && s.by_type[k] != null || s.rows === 0) ? M.sites.reduce((a, s) => a + ((s.by_type && s.by_type[k]) || 0), 0) : null);
    const year = sum('year'), month = sum('month'), trial = sum('trial'), unk = sum('unknown');
    const paid = year != null && month != null ? year + month : null;
    const kpis = [
      // 會員有效訂閱＝核心重點總覽（青檸綠）；付費會員＝次要摘要（柔粉紫）；試用會員是「待轉付費、需重點關注」→ 暖橙（為 0 時改回中性白卡）
      ok && M.total_rows != null ? kpi('lime', 'star', '會員有效訂閱', kv(fmtN(M.total_rows), '人'), `<span>${esc(md(M.as_of_et))} 快照 · 全站合計</span>${M.total_appstle_calib != null ? `<span>Appstle 校準 ${fmtN(M.total_appstle_calib)}（${esc(md(M.calib_day))}）</span>` : ''}`) : kpi('gray', 'star', '會員有效訂閱', kstate(OUTAGE()), `<span>${esc(M.reason || '')}</span>`),
      ok && paid != null ? kpi('orchid', 'users', '付費會員（月繳＋年繳）', kv(fmtN(paid), '人'), `<span>年繳 ${fmtN(year)} · 月繳 ${fmtN(month)}${unk ? ` · 未標方案 ${fmtN(unk)}` : ''}</span>`)
        : kpi('gray', 'users', '付費會員（月繳＋年繳）', kstate(OUTAGE()), `<span>${ok ? '方案類型資料不完整' : esc(M.reason || '')}</span>`),
      ok && trial != null ? kpi(trial > 0 ? 'warn' : 'white', 'clock', '試用會員（待轉付費）', kv(fmtN(trial), '人'), `<span>${trial > 0 ? `佔有效訂閱 ${pct(trial, M.total_rows)}% · 重點關注轉付費` : '目前沒有試用中的會員'}</span>`)
        : kpi('gray', 'clock', '試用會員（待轉付費）', kstate(OUTAGE()), `<span>${ok ? '方案類型資料不完整' : esc(M.reason || '')}</span>`),
      countKpi('promo', 'link', '推廣動作紀錄', rowsOf('promo', S.ch).filter((r) => !/短號/.test(r.target || '')).length),
    ];
    let chart;
    if (!ok) chart = `<section class="card"><div class="card-head"><h3 class="card-title">會員有效訂閱 ${OUTAGE()}</h3></div><p class="note">${esc(M.reason || '讀不到會員統計')}。這裡不顯示 0。</p></section>`;
    else {
      chart = `<section class="card" aria-labelledby="mb-h"><div class="card-head"><h3 class="card-title" id="mb-h">${ib('star')}會員有效訂閱（各站）</h3>
          <span class="card-sub">${esc(mdhm(M.as_of_et))} ET 快照 · 全站合計 <b class="num">${M.total_rows != null ? fmtN(M.total_rows) : '資料中斷'}</b> 人${M.total_appstle_calib != null ? ` · Appstle 校準 ${fmtN(M.total_appstle_calib)}（${esc(md(M.calib_day))}）` : ''}</span></div>
        ${memberChart(M, chartWidth())}
        <div class="legend"><span><i class="bar" style="background:var(--g-bar-ramp)"></i>有效訂閱（同站按電子郵件去重；色階依人數高低，最高一站加深色數字）</span><span><i class="bar" style="background:var(--warn-dot);height:4px;vertical-align:3px;box-shadow:0 0 0 1px var(--charcoal)"></i>Appstle 後台校準數（${esc(md(M.calib_day))}）</span></div>
        <p class="note" style="margin-top:8px">定義：${esc(M.definition)}。公開頁只顯示人數。資料頻率：一次性快照，非每日更新；趨勢與上週差 ${badge('待串接', 'pending')}（需要每週同口徑快照）。</p>
        <details class="data-table"><summary>查看各站數值表</summary>${dtBody(`
          ${tableWrap('各站會員數值表', `<table class="w720"><thead><tr><th scope="col">站點</th><th scope="col" class="n">有效訂閱</th><th scope="col" class="n">試用</th><th scope="col" class="n">月繳</th><th scope="col" class="n">年繳</th><th scope="col" class="n">未標方案</th><th scope="col" class="n">Appstle 校準</th></tr></thead><tbody>
          ${M.sites.map((s) => `<tr><th scope="row">${esc(s.site)}</th><td class="n">${s.rows != null ? fmtN(s.rows) : OUTAGE()}</td>${['trial', 'month', 'year', 'unknown'].map((k) => `<td class="n">${s.by_type && s.by_type[k] != null ? fmtN(s.by_type[k]) : s.rows === 0 ? '<span class="na">—</span>' : OUTAGE()}</td>`).join('')}<td class="n">${s.appstle_calib != null ? fmtN(s.appstle_calib) : OUTAGE()}</td></tr>`).join('')}</tbody></table>`)}`)}
        </details></section>`;
    }
    const checklist = ['社區貼文', '預告片（放在主節目裡）', '預告片（單獨長片）', '預告片（Shorts）', '主持人口播', '會員網首頁大圖／置頂', '限時免費公開觀看', '附會員網連結'];
    return `${secHead('<span id="sec-mb">推廣會員與會員節目</span>', `會員人數為全站資料${S.ch ? '（不隨頻道篩選）' : ''} · 推廣紀錄${S.ch ? '依所選頻道' : '含全部頻道'}`, goFormBtn('promo-membership'))}
        ${kpiRow(kpis)}
        ${chart}
        <div class="grid-2">
          <section class="card"><div class="card-head"><h3 class="card-title">${ib('check', 'lime')}會員節目檢查卡</h3><span class="card-sub">每個會員節目建議做到的推廣；未勾為提醒，頻率由經理決定</span></div><ul class="checklist">${checklist.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>
          ${pendingCard('單次推廣帶來的會員數', '推廣連結加上來源標記（UTM）後，依動作識別碼呈現同口徑歸因結果。在此之前，推廣動作與訂閱變化僅為時間對照。', ['推廣連結的來源標記規則與落地頁', '會員網的歸因資料來源與可公開範圍'])}
        </div>
        <section class="stack"><div class="card-head" style="margin:0"><h3 class="card-title">${ib('link', 'orange')}推廣動作紀錄（會員／會員節目）${formStateBadge('promo')}</h3><span class="card-sub">上方直接記一筆 · 一列一個動作</span></div>
          ${promoCard('membership')}
          ${fOn('promo') ? promoTable((r) => !/短號/.test(r.target || ''), '會員推廣紀錄表') : syncPlaceholder('推廣動作紀錄')}</section>`;
  }

  /* ---------- 5. 推廣短號（短信訂閱） ---------- */
  // Slooce 直連：D.sms.keywords（每關鍵詞摘要）、D.sms.window（近 7 個報表日，太平洋時間）、D.sms.series（推廣中每短號每日新訂閱）
  // 對照：D.sms.shortcodes（status：active＝推廣中、standby＝已設未推廣）；尚未抓到資料時數字欄顯示「待串接」，不顯示 0
  const signed = (n) => (n == null ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtN(Math.abs(n))}`);
  // 已設未推廣口徑（總覽「工作台健康度」短號環與本分頁 summary 共用，數字一律由 D.sms.shortcodes 動態計算）：
  // 以關鍵詞計數＝頻道關鍵詞＋總站共用關鍵詞（shared=true）；選了頻道時只算該頻道的關鍵詞（共用關鍵詞不屬於任何頻道）。
  function standbyMix(ch) {
    const stb = (D.sms.shortcodes || []).filter((x) => x.status === 'standby');
    const own = stb.filter((x) => !x.shared && (!ch || x.channel_key === ch));
    const shared = ch ? [] : stb.filter((x) => x.shared);
    return { total: own.length + shared.length, own: own.length, chN: new Set(own.map((x) => x.channel_key).filter(Boolean)).size,
      sharedN: shared.length, sharedKw: shared.map((x) => x.keyword).filter(Boolean).join('、') };
  }
  // 已設未推廣細項：3 台頻道＋1 總站共用 KX；沒有共用關鍵詞時不顯示共用部分（環副字 title 與分頁 summary 共用）
  function standbyParts(m) {
    return [m.chN ? `${m.chN} 台頻道` : '', m.sharedN ? `${m.sharedN} 總站共用 ${m.sharedKw}` : ''].filter(Boolean).join('＋');
  }
  // 總覽環副字（短版，避免擠壞環形版面）：已設未推廣 4 個關鍵詞；細項放在副字元素的 title（standbyRingTitle）
  function standbyRingText(m) {
    return m.total ? `已設未推廣 ${m.total} 個關鍵詞` : '';
  }
  // 同 standbyRingText，但「已設未推廣」與「N 個關鍵詞」各自不斷行，換行只發生在兩段之間的空白
  function standbyRingHtml(m) {
    return m.total ? `<span style="white-space:nowrap">已設未推廣</span> <span style="white-space:nowrap">${Number(m.total)} 個關鍵詞</span>` : '';
  }
  function standbyRingTitle(m) {
    return m.total ? standbyParts(m) : '';
  }
  // 推廣短號分頁 summary：已設未推廣（4 個關鍵詞：3 台頻道＋1 總站共用 KX）
  function standbySummaryText(m) {
    const parts = standbyParts(m);
    return `已設未推廣（${m.total} 個關鍵詞${parts ? `：${parts}` : ''}）`;
  }
  function smsTable(list, SM, live, id, label, emptyText) {
    const W = SM.window || {};
    const sum = (k) => (live ? (SM.keywords || []).find((x) => x.keyword === k.keyword) : null);
    const hold = live ? '<span class="na">—</span>' : badge(SM.state === '資料中斷' ? '資料中斷' : '待串接', SM.state === '資料中斷' ? 'outage' : 'pending');
    const num = (v) => (v == null ? hold : `<span class="num">${fmtN(v)}</span>`);
    const rows = list.map((k) => {
      const x = sum(k);
      const lc = x && x.latest_complete ? `${num(x.latest_complete.new)}<div class="na">${esc(md(x.latest_complete.date))}</div>` : hold;
      const has = x && x.d7_new != null;
      const dateCell = has && W.start
        ? `<span class="num">${esc(md(W.start))}–${esc(md(W.end))}</span>${x.covered_days < W.days ? `<div class="na">僅 ${x.covered_days} 天有資料</div>` : ''}${W.includes_today ? `<div class="cell-stack">${badge('含今日（未完整）', 'muted')}</div>${x.today_partial ? `<div class="na">今日（未完整）${esc(md(x.today_partial.date))}：新訂閱 ${fmtN(x.today_partial.new)}</div>` : ''}` : ''}`
        : hold;
      return `<tr data-kw="${esc(k.keyword)}"><th scope="row">${esc(k.channel)}${k.shared ? ` ${badge('共用', 'muted')}` : ''}</th><td><span class="code-pill num">${esc(k.shortcode)}</span></td><td><b class="num">${esc(k.keyword)}</b></td>
        <td class="n">${lc}</td><td class="n">${has ? num(x.d7_new) : hold}</td><td class="n">${has ? num(x.d7_unsub) : hold}</td><td class="n">${has ? `<span class="num">${signed(x.net)}</span>` : hold}</td><td class="d">${dateCell}</td></tr>`;
    }).join('') || `<tr><td colspan="8"><span class="na">${esc(emptyText)}</span></td></tr>`;
    return tableWrap(label, `<table class="w720" id="${id}"><caption class="sr">${esc(label)}</caption><thead><tr><th scope="col">頻道</th><th scope="col">短號</th><th scope="col">關鍵詞</th>
      <th scope="col" class="n">最新完整日新訂閱</th><th scope="col" class="n">近 7 日新訂閱</th><th scope="col" class="n">近 7 日退訂</th><th scope="col" class="n">淨增（新訂閱−退訂）</th><th scope="col">統計日期（太平洋時間）</th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  function viewSms() {
    const SM = D.sms;
    const live = SM.source === 'slooce' && Array.isArray(SM.keywords) && SM.keywords.length > 0;
    const map = SM.shortcodes || [];
    const inCh = (k) => !S.ch || k.channel_key === S.ch;
    const actAll = map.filter((k) => k.status === 'active'), stbAll = map.filter((k) => k.status === 'standby');
    const act = actAll.filter(inCh), stb = stbAll.filter(inCh);
    const sumOf = (k) => (SM.keywords || []).find((x) => x.keyword === k.keyword) || {};
    const total = (f) => act.reduce((s, k) => (s == null || sumOf(k)[f] == null ? null : s + sumOf(k)[f]), 0);
    const W = SM.window || {};
    const codes = [...new Set(act.map((k) => k.shortcode))];
    // KPI：推廣中短號＝柔粉紫（進行中摘要）；每日短信訂閱＝核心正向（青檸綠）；淨增＝白卡；推廣紀錄＝共用計數卡
    const k1 = kpi('orchid', 'phone', '推廣中短號', kv(fmtN(act.length), '個關鍵詞'),
      codes.length ? codes.map((c) => `<span class="code-chip">${esc(c)}</span>`).join('') : `<span>${S.ch ? '這個頻道目前沒有推廣中的短號' : '—'}</span>`);
    let k2, k3;
    const lcNew = act.length && act.every((k) => sumOf(k).latest_complete) ? act.reduce((s, k) => s + sumOf(k).latest_complete.new, 0) : null;
    if (live && SM.state === '正常' && act.length) {
      k2 = kpi('lime', 'phone', '每日短信訂閱', kv(lcNew == null ? '—' : fmtN(lcNew), '則'), `<span>${esc(md(SM.latest_date))} 新訂閱（最新完整日，太平洋時間）</span>`);
      const n = total('net');
      k3 = kpi('white', 'trend', '近 7 日淨增（推廣中）', kv(signed(n), '則'), `<span>新訂閱 ${fmtN(total('d7_new'))} · 退訂 ${fmtN(total('d7_unsub'))}</span><span>${esc(md(W.start))}–${esc(md(W.end))}${W.includes_today ? ' · 含今日（未完整）' : ''}</span>`);
    } else if (live && SM.state === '資料中斷') {
      k2 = kpi('gray', 'phone', '每日短信訂閱', kstate(OUTAGE()), `<span>最後成功值 ${lcNew == null ? '—' : fmtN(lcNew)} 則 · ${esc(md(SM.latest_date))}</span>`);
      k3 = kpi('gray', 'trend', '近 7 日淨增（推廣中）', kstate(OUTAGE()), `<span>${esc(SM.reason || '')}</span>`);
    } else if (live) {
      k2 = kpi('soft', 'phone', '每日短信訂閱', kstate(badge('無推廣中短號', 'muted')), '<span>這個頻道目前沒有推廣中的短號</span>');
      k3 = kpi('white', 'list', '已設未推廣', kv(fmtN(stb.length), '個關鍵詞'), '<span>已預先設置、目前未在節目中推廣</span>');
    } else if (SM.state === '正常' || (SM.state === '資料中斷' && Object.keys(SM.latest || {}).length)) {
      // 舊路徑：人工投遞的每日訂閱聚合表（date,shortcode,subscribers）
      const useCodes = Object.keys(SM.latest || {}).filter((c) => !S.ch || act.some((k) => k.shortcode === c));
      const sameDay = useCodes.filter((c) => SM.latest[c].date === SM.latest_date);
      const tot = sameDay.reduce((s, c) => s + SM.latest[c].subscribers, 0);
      k2 = SM.state === '資料中斷' ? kpi('gray', 'phone', '每日短信訂閱', kstate(OUTAGE()), `<span>最後成功值 ${fmtN(tot)} · ${esc(md(SM.latest_date))}</span>`)
        : kpi('lime', 'phone', '每日短信訂閱', kv(fmtN(tot), '人'), `<span>${esc(md(SM.latest_date))}</span>`);
      k3 = kpi('white', 'list', '已設未推廣', kv(fmtN(stb.length), '個關鍵詞'), '<span>已預先設置、目前未在節目中推廣</span>');
    } else {
      k2 = kpi(SM.state === '資料中斷' ? 'gray' : 'soft', 'phone', '每日短信訂閱', kstate(badge(SM.state, SM.state === '資料中斷' ? 'outage' : 'pending')), `<span>${esc(SM.reason || '')}</span>`);
      k3 = kpi('white', 'list', '已設未推廣', kv(fmtN(stb.length), '個關鍵詞'), '<span>已預先設置、目前未在節目中推廣</span>');
    }
    const kpis = [k1, k2, k3, countKpi('promo', 'link', '短號推廣紀錄', rowsOf('promo', S.ch).filter((r) => /短號/.test(r.target || '')).length)];

    // 口徑小字（不含檔名、路徑）
    const metric = SM.metric || {};
    const basis = live
      ? `來源 Slooce 報表 · 統計日期依 Slooce 報表日（太平洋時間）· 當天為未完整日，另標「今日（未完整）」${metric.new ? ` · ${esc(metric.new)}；${esc(metric.unsub)}` : ''}${SM.last_update_et ? ` · 最近成功抓取 ${esc(etTime(SM.last_update_et))}` : ''}`
      : `${esc(SM.reason || 'Slooce 每日訂閱報表尚未串接')}；數字欄顯示待串接，不顯示 0`;
    const stale = live && SM.state === '資料中斷' ? `<p class="alert outage" style="margin-bottom:12px">${esc(SM.reason || '資料中斷')}</p>` : '';
    const actCard = `<section class="card table-card" aria-labelledby="sm-act"><div class="card-head"><h3 class="card-title" id="sm-act">${ib('phone')}推廣中（${actAll.length} 個） ${srcBadge(SM.state)}</h3>
        <span class="card-sub">${basis}${S.ch ? ` · 已依頻道篩選，顯示 ${act.length} 個` : ''}</span></div>${stale}
        ${smsTable(act, SM, live, 'sms-active', '推廣中短號關鍵詞表', '這個頻道目前沒有推廣中的短號關鍵詞')}</section>`;
    const stbCard = `<section class="card table-card" aria-labelledby="sm-stb"><details class="data-table" id="sms-standby" open style="margin-top:0"><summary id="sm-stb">${esc(standbySummaryText(standbyMix(null)))}</summary>${dtBody(`
        <p class="note">已預先設置、目前未在節目中推廣${S.ch ? ` · 已依頻道篩選，顯示 ${stb.length} 個` : ''}。數字口徑同上表。</p>
        ${smsTable(stb, SM, live, 'sms-standby-table', '已設未推廣短號關鍵詞表', '這個頻道沒有已設未推廣的短號關鍵詞')}`)}</details></section>`;

    // 每日曲線：全部頻道＝推廣中各短號每日新訂閱合計；選了頻道＝該頻道關鍵詞；今天（未完整）不畫、缺日斷線
    let curve;
    const series = SM.series || {};
    if (Object.keys(series).length) {
      const Wd = Math.max(280, window.innerWidth < 768 ? chartWidth() : Math.floor((chartWidth() - 16) / 2));
      const unit = live ? '則' : '人';
      let items;
      if (live && S.ch) items = [...act, ...stb].filter((k) => (SM.series_by_keyword || {})[k.keyword]).map((k) => [`${k.shortcode} · ${k.keyword} · ${k.channel}`, SM.series_by_keyword[k.keyword]]);
      else if (live) items = Object.keys(series).map((c) => [`${c} · ${actAll.filter((k) => k.shortcode === c).map((k) => k.keyword).join('、')}`, series[c]]);
      else items = Object.keys(series).filter((c) => !S.ch || act.some((k) => k.shortcode === c)).map((c) => [c, series[c]]);
      items = items.filter((x) => x[1] && x[1].length);
      curve = `<section class="card" aria-labelledby="sm-h"><div class="card-head"><h3 class="card-title" id="sm-h">${ib('trend', 'orchid')}${live ? '每日新訂閱（完整報表日）' : '每日短信訂閱曲線'} ${srcBadge(SM.state)}</h3>
          <span class="card-sub">${live ? `${S.ch ? esc(chName(S.ch)) : '推廣中關鍵詞依短號合計'} · 日期依 Slooce 報表日（太平洋時間）· 今日未完整不畫` : `口徑：${esc(SM.subscribers_meaning || '待確認')} · 最新 ${esc(SM.latest_date)}`}</span></div>
        ${!live && SM.state === '資料中斷' ? `<p class="alert outage" style="margin-bottom:12px">${esc(SM.reason)}</p>` : ''}
        ${items.length ? `<div class="grid-2">${items.map(([t, pts]) => `<div><h4 class="card-title" style="font-size:.875rem">${esc(t)}</h4>${lineChart(pts, Wd, `${t} 每日${live ? '新訂閱' : '訂閱數'}`, `${pts[0].date} 至 ${pts[pts.length - 1].date}`, unit)}</div>`).join('')}</div>` : '<p class="note">這個頻道沒有短號關鍵詞，沒有對應曲線。</p>'}
      </section>`;
    } else {
      curve = pendingCard('Slooce 每日短信訂閱曲線', `取得每日訂閱報表後，這裡將顯示各短號的訂閱變化。${esc(SM.reason || '')}；目前不畫圖、不顯示 0。`, SM.needs, SM.state === '資料中斷' ? '資料中斷' : '待串接');
    }
    return `${secHead('<span id="sec-sms">推廣短號（短信訂閱）</span>', `${scopeLabel()} · 記錄既有短號推廣，觀察每日訂閱變化`, goFormBtn('promo-sms'))}
        ${kpiRow(kpis)}
        ${actCard}
        ${stbCard}
        ${curve}
        <section class="stack"><div class="card-head" style="margin:0"><h3 class="card-title">${ib('link', 'orange')}短號推廣紀錄 ${formStateBadge('promo')}</h3><span class="card-sub">推廣項目、YouTube 社區貼文、畫面素材（口播卡片／字幕條／二維碼）</span></div>
          ${promoCard('sms')}
          ${fOn('promo') ? promoTable((r) => /短號/.test(r.target || ''), '短號推廣紀錄表', true) : syncPlaceholder('短號推廣紀錄')}</section>`;
  }

  /* ---------- 單集詳情 ---------- */
  const mcell = (p, k) => {
    if (!p) return '<span class="na">—</span>';
    if (p.state !== '完整' && p.state !== '部分') return p.state === '資料中斷' ? OUTAGE() : `<span class="na">${esc(p.state === '後台沒讀' ? '未取得 · 後台沒讀' : p.state)}</span>`;
    const m = p[k];
    if (!m || m.s) return `<span class="na">未取得 · ${esc((m && m.s) || '這次沒抓')}</span>`;
    return `<span class="num">${esc(m.v)}</span>${m.unverified ? ' <span class="na">未核實</span>' : ''}`;
  };
  function cardHtml(e) {
    const o = e.official, d = e.detect || {}, pk = e.package || {};
    const judged = e.verdict_state === '已判定';
    let h = `<div class="dlg-head">${vidOf(e) ? `<img alt="" src="${esc(thumb(e))}" onerror="this.remove()">` : ''}<div>
      <h2 id="card-title">${esc(e.title)}</h2>
      <div class="meta">${esc(e.channel_name)} · ${esc(e.series)} · ${esc(e.form)} · ${esc(mdhm(e.start_et))} ET 發佈${e.end_et ? ` · ${esc(hm(e.end_et))} 下播` : ''}${vidOf(e) ? ` · <a class="ext" href="${esc(ytLink(e))}" target="_blank" rel="noopener noreferrer">在 YouTube 開啟</a>` : ''}</div>
      </div><button class="close" data-close aria-label="關閉">✕</button></div><div class="dlg-body">`;
    h += '<section><h3>流量比值與判定</h3><div class="kv">';
    if (judged && o.ratio != null) {
      h += `<div><div class="k">比值（${esc(e.rule)}判定）</div><div class="v ratio ${ratioTone(e)}">${r2(o.ratio)}</div><div class="s">${verdictBadge(e)}</div></div>
        <div><div class="k">判定時間</div><div class="v" style="font-size:1rem">${esc(mdhm(o.due_et))} ET</div><div class="s">當時觀看 ${o.views != null ? fmtN(Math.round(o.views)) : '資料中斷'}；同期中位數 ${o.baseline_views != null ? fmtN(Math.round(o.baseline_views)) : '資料中斷'}（近 ${esc(o.basis || '')}，${o.n ?? '?'} 集）</div></div>`;
    } else h += `<div><div class="k">比值</div><div class="s">${verdictBadge(e)}</div>${e.verdict_state === '等待' ? `<div class="s">${esc(e.rule)}才判定</div>` : ''}</div>`;
    if (e.warn1h) h += `<div><div class="k">1 小時預警</div><div class="v">${r2(e.warn1h.ratio) || '—'}</div><div class="s">${badge((VERD[e.warn1h.verdict] || [e.warn1h.verdict])[0], (VERD[e.warn1h.verdict] || [0, 'muted'])[1])}</div></div>`;
    if (e.recheck) h += `<div><div class="k">複查（${esc(e.recheck.rule || '')}）</div>${e.recheck.done ? `<div class="v">${r2(e.recheck.ratio) || '—'}</div><div class="s">${e.recheck.verdict ? badge((VERD[e.recheck.verdict] || [e.recheck.verdict])[0], (VERD[e.recheck.verdict] || [0, 'muted'])[1]) : ''} ${esc(mdhm(e.recheck.due_et))} ET</div>` : `<div class="s">${badge('判定中', 'info')} 預計 ${esc(mdhm(e.recheck.due_et))} ET</div>`}</div>`;
    if (e.latest) h += `<div><div class="k">最新公開觀看數</div><div class="v">${fmtN(Math.round(e.latest.views))}</div><div class="s">${esc(mdhm(e.latest.at_et))} ET</div></div>`;
    h += '</div>';
    if (e.thin) h += '<p class="note" style="margin-top:8px">這個頻道樣本不足，比值只記錄、僅供參考。</p>';
    h += '</section>';

    h += '<section><h3>流量不好時有沒有及時處理</h3><div class="box">';
    if (!judged) h += `${verdictBadge(e)} 還沒有判定，所以不看有沒有處理。`;
    else if (!d.low) h += `比值 ${D.rules.low_ratio.toFixed(2)} 以上，不需要處理。`;
    else {
      const t = d.timely || {};
      h += `<div class="cell-stack" style="margin-bottom:6px"><b>2 小時檢查點</b>${timelyBadge(t)}${t.check_et ? `<span class="na">${esc(t.anchor)}後 2 小時＝${esc(mdhm(t.check_et))} ET（容許 30 分鐘讀取間隔）</span>` : ''}</div>`;
      const lead = `判定 <b>${esc(mdhm(d.judged_et))} ET</b>（比值低於 ${D.rules.low_ratio.toFixed(2)}）→ `;
      if (d.state === '已更換') h += `${lead}第一次更換 <b>${esc(mdhm(d.first_action_et))}</b>（${esc(d.first_action)}），相隔 ${d.gap_h} 小時。`;
      else if (d.state === '判定前已更換') h += `${lead}判定前就已更換：<b>${esc(mdhm(d.first_action_et))}</b>（${esc(d.first_action)}）。`;
      else if (d.state === '有 A/B 測試') h += `${lead}有 A/B 測試（${esc(mdhm(d.ab_seen_et))} 讀到；開始時間後台沒給）。`;
      else if (d.state === '未見更換') h += `${lead}${e.thin ? badge('未換 · 樣本不足', 'muted') : badge('未換', 'bad')} 到目前沒看到換標題、換縮圖或 A/B。${d.ab_unknown ? 'A/B 狀態：後台沒讀。' : ''}`;
      else if (d.state === '資料中斷') h += `${lead}${OUTAGE()} 這段時間讀取中斷，不算沒處理。`;
      else if (d.state === '包裝紀錄開始前') h += `${lead}包裝紀錄 ${esc(md(D.rules.package_log_since))} 才開始，這一集沒有紀錄。`;
      else h += `${lead}${badge('未取得', 'muted')} 這一集沒有讀取紀錄。`;
      if (d.outages) h += `<div class="na" style="margin-top:6px">這段時間的資料中斷：${d.outages.map((x) => `${esc(mdhm(x.start_et))}–${esc(x.end_et ? hm(x.end_et) : '現在')}（${esc(x.reason)}）`).join('、')}</div>`;
      const said = saidFor(e);
      h += `<div style="margin-top:10px"><b>經理說明：</b>${said.length ? said.map((r) => `${badge(r.action || '已說明', 'ok')} ${esc(r.reason || '')} ${esc(r.note || '')} ${stMini(r)}`).join('<br>') : fOn('packaging') ? '<span class="na">還沒填</span>' : noRec()}
        <div style="margin-top:8px"><button type="button" class="btn secondary" data-fill-pk="${esc(e.id)}">${icon('pen')}填換包裝說明</button></div></div>`;
    }
    h += '</div></section>';

    h += '<section><h3>展示量、點擊率（YouTube Studio）</h3>';
    if (pk.before_log) h += `<p class="note">包裝紀錄 ${esc(md(D.rules.package_log_since))} 才開始，這一集沒有紀錄。</p>`;
    else if (!pk.reads) h += `<p class="note">${badge('未取得', 'muted')} 這一集還沒有任何讀取紀錄。</p>`;
    else {
      const P = pk.points || {};
      const cols = [['first', '首次'], ['30m', '30 分鐘'], ['2h', e.form === '錄播' ? '發佈後 2 小時' : '下播後 2 小時'], ['6h', '6 小時'], ['next_morning', '隔天早上'], ['latest', '最新']];
      h += tableWrap('展示量點擊率追蹤表', `<table class="w720"><thead><tr><th scope="col">測點</th>${cols.map(([k, n]) => `<th scope="col">${n}<div class="na">${P[k] && P[k].read_et ? esc(mdhm(P[k].read_et)) : ''}</div></th>`).join('')}</tr></thead><tbody>
        ${[['impressions', '展示量'], ['ctr', '點擊率'], ['views', '觀看']].map(([k, n]) => `<tr><th scope="row">${n}</th>${cols.map(([c]) => `<td>${mcell(P[c], k)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      if (e.studio_2h) h += `<p class="note">2 小時基準讀取：${esc(e.studio_2h)}</p>`;
    }
    h += '</section>';
    if (!pk.before_log && pk.reads) {
      h += '<section><h3>包裝時間軸</h3><ul class="tl">';
      h += `<li><div class="when">${esc(mdhm(e.start_et))} ET　發佈</div><div class="diff">${esc(pk.title_first || e.title)}</div></li>`;
      (pk.timeline || []).forEach((x) => {
        h += `<li><div class="when">${esc(mdhm(x.t))} ET 前後</div>${badge(x.label, x.manual ? 'warn' : 'info')}
          ${x.kind === 'title' && x.before && x.after && x.before !== x.after ? `<div class="diff"><s>${esc(x.before)}</s><br>→ ${esc(x.after)}</div>` : ''}
          ${x.kind === 'thumb' ? '<div class="na">縮圖變化以公開縮圖推定（有快取，時間可能偏晚）</div>' : ''}</li>`;
      });
      (d.outages || []).forEach((x) => { h += `<li class="out"><div class="when">${esc(mdhm(x.start_et))}–${esc(x.end_et ? hm(x.end_et) : '現在')} ET</div>${OUTAGE()} <span class="na">${esc(x.reason)}</span></li>`; });
      h += '</ul>';
      if (!(pk.timeline || []).length) h += '<p class="note" style="margin-top:8px">發佈後沒有看到標題或縮圖變更。</p>';
      h += '</section>';
      const ab = pk.ab || {};
      h += `<section><h3>A/B 測試</h3><div class="box">${ab.variants ? `${badge(ab.status === '測試中' ? 'A/B 測試中' : ab.status, ab.status === '測試中' ? 'info' : 'ok')} <span class="na">最後讀取 ${esc(mdhm(ab.last_seen_et))} ET · 開始時間：後台沒給</span>
        ${ab.variants.length ? `<table class="w480" style="margin-top:8px"><tbody>${ab.variants.map((v, i) => `<tr><th scope="row" style="white-space:nowrap">版本 ${i + 1}${v.winner ? ' ' + badge('勝出', 'ok') : ''}</th><td class="t">${esc(v.title)}</td><td class="n">${esc(v.share)}</td></tr>`).join('')}</tbody></table><p class="note">百分比＝觀看時間佔比。標題相同代表測的是縮圖。</p>` : ''}`
        : (ab.status === '後台沒讀' || !ab.status ? `${badge('未取得', 'muted')} 後台沒讀` : badge(ab.status, 'muted'))}</div></section>`;
    }
    h += `<section><h3>之後會接上</h3><div class="chips">${['原因判斷（點擊率／展示量 vs 同類型週基準）', '建議改法', '換後效果比對', '歷史參考點擊率'].map((x) => badge(`${x} · 待串接`, 'pending')).join('')}</div></section>`;
    return h + '</div>';
  }

  /* ---------- 互動：燈箱、圖表提示框、波紋、數字進場 ---------- */
  let lbTrigger = null;
  function openLightbox(v, trigger) {
    if (!VID_RE.test(v || '')) return;
    const e = D.episodes.find((x) => vidOf(x) === v);
    const dlg = $('#lightbox'), img = $('#lb-img'), media = $('#lb-media');
    media.classList.remove('is-broken');
    img.dataset.fallback = thumbUrl(v, 'mqdefault');
    img.alt = e ? `${e.title}（縮圖）` : '節目縮圖';
    img.src = thumbUrl(v, 'hqdefault');
    $('#lb-title').innerHTML = `${esc(e ? e.title : '節目縮圖')}<span class="lb-meta">${e ? `${esc(chName(e.channel_key))} · ${esc(mdhm(e.start_et))} ET 發佈${thumbChanges(e).length ? ` · 已換縮圖 ${thumbChanges(e).length} 次（顯示目前公開縮圖）` : ''}` : ''}</span>`;
    $('#lb-link').setAttribute('href', ytUrl(v));
    lbTrigger = trigger || null;
    const panel = $('.lb-panel', dlg);
    if (lbAnim) { lbAnim.cancel(); lbAnim = null; }
    clearTimeout(lbCloseTimer);
    dlg.classList.remove('closing');
    const wasOpen = dlg.open;
    if (!wasOpen) dlg.showModal();
    // 彈性縮放進場：以縮圖所在位置為縮放原點，scale 0.92→1＋淡入（毛玻璃背景由 CSS 漸入）
    if (!wasOpen && !REDUCED() && panel && panel.animate) {
      const pr = panel.getBoundingClientRect(), tr = trigger && trigger.getBoundingClientRect ? trigger.getBoundingClientRect() : null;
      const ox = tr ? Math.max(0, Math.min(pr.width, tr.left + tr.width / 2 - pr.left)) : pr.width / 2;
      const oy = tr ? Math.max(0, Math.min(pr.height, tr.top + tr.height / 2 - pr.top)) : pr.height / 2;
      panel.style.transformOrigin = `${ox.toFixed(0)}px ${oy.toFixed(0)}px`;
      lbAnim = panel.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 560, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
      lbAnim.onfinish = () => { lbAnim = null; };
    }
    const c = $('.lb-close', dlg); if (c) c.focus({ preventScroll: true });
  }
  // 關閉：反向轉場（縮回＋淡出、毛玻璃退場）約 0.13 秒後真正關閉；Esc／點遮罩／關閉鈕都走這裡
  let lbAnim = null, lbCloseTimer = 0;
  function closeLightbox() {
    const dlg = $('#lightbox');
    if (!dlg || !dlg.open || dlg.classList.contains('closing')) return;
    const panel = $('.lb-panel', dlg);
    if (REDUCED() || !panel || !panel.animate) { dlg.close(); return; }
    if (lbAnim) { lbAnim.cancel(); lbAnim = null; }
    dlg.classList.add('closing');
    lbAnim = panel.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 130, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
    lbCloseTimer = setTimeout(() => { if (dlg.open) dlg.close(); }, 135);
  }
  // KPI 與圖表數字滾動：分頁切換時從 0 遞增；切換頻道等同頁更新時從「舊值」平滑滾到「新值」。
  // 只處理純數字；「資料中斷」等文字不動，也不會顯示成 0。
  const NUM_RE = /^([\d,]+(?:\.\d+)?)(%?)$/;
  function numKeyOf(el, idx) { const k = el.closest('.kpi'); const l = k && $('.kpi-label', k); return l ? `k:${l.textContent}` : `c:${idx}`; }
  function collectNums(root) {
    const out = {};
    let ci = 0;
    $$('.metric-v, [data-count]', root).forEach((el) => {
      const key = el.classList.contains('metric-v') ? numKeyOf(el, 0) : `c:${ci++}`;
      const n = el.firstChild, m = n && n.nodeType === 3 && NUM_RE.exec((el.dataset.final || n.nodeValue).trim());
      if (m) out[key] = parseFloat(m[1].replace(/,/g, ''));
    });
    return out;
  }
  function countUp(root, from) {
    if (REDUCED()) return;
    let ci = 0;
    $$('.metric-v, [data-count]', root).forEach((el) => {
      const key = el.classList.contains('metric-v') ? numKeyOf(el, 0) : `c:${ci++}`;
      const n = el.firstChild;
      if (!n || n.nodeType !== 3) return;
      const m = NUM_RE.exec(n.nodeValue.trim());
      if (!m) return;
      const target = parseFloat(m[1].replace(/,/g, ''));
      if (!isFinite(target)) return;
      const start = from && from[key] != null ? from[key] : 0;
      if (start === target || (!from && target === 0)) return;
      const dec = (m[1].split('.')[1] || '').length, comma = m[1].includes(',');
      const show = (v) => (dec ? v.toFixed(dec) : comma ? Math.round(v).toLocaleString('en-US') : String(Math.round(v))) + m[2];
      const final = n.nodeValue, t0 = performance.now(), dur = from ? 720 : 950;
      el.dataset.final = final;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        const e = k >= 1 ? 1 : 1 - Math.pow(2, -10 * k);   // expo-out：前段快、尾段柔順收住
        n.nodeValue = k >= 1 ? final : show(start + (target - start) * e);
        if (k < 1) requestAnimationFrame(step); else delete el.dataset.final;
      };
      n.nodeValue = show(start);
      requestAnimationFrame(step);
    });
  }

  /* ---------- 滑動選中膠囊（側欄／手機頂部導覽／篩選膠囊列） ---------- */
  // 以 offset* 量測（不受按壓 scale 等 transform 影響）；位置寫進 CSS 變數，畫面只靠 transform 移動
  const offPos = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
  function setInd(ind, p, instant) {
    if (!ind || !p || !p.w) return;
    const now = REDUCED() || instant || !ind.classList.contains('on');   // 第一次定位不滑動
    if (now) ind.classList.add('ind-instant');
    const st = ind.style;
    st.setProperty('--x', p.x.toFixed(2)); st.setProperty('--y', p.y.toFixed(2));
    st.setProperty('--w', p.w.toFixed(2)); st.setProperty('--h', p.h.toFixed(2));
    ind.classList.add('on');
    if (now) { void ind.offsetWidth; ind.classList.remove('ind-instant'); }
  }
  const readInd = (ind) => (ind && ind.classList.contains('on') ? ['x', 'y', 'w', 'h'].reduce((o, k) => (o[k] = parseFloat(ind.style.getPropertyValue(`--${k}`)) || 0, o), {}) : null);
  function alignTabInd(instant) {
    const row = $('#tabs'), ind = row && $('.tab-ind', row), cur = row && $('a[aria-current="page"]', row);
    if (!ind || !cur) return;
    row.classList.add('has-ind');
    setInd(ind, offPos(cur), instant);
  }
  function alignSeg(seg, instant, from) {
    const ind = $(':scope > .seg-ind', seg), cur = $('button[aria-pressed="true"]', seg);
    if (!ind || !cur) return;
    seg.classList.add('has-ind');
    if (from) setInd(ind, from, true);   // 篩選後整列重繪：先放回舊位置，再彈性滑到新選項
    setInd(ind, offPos(cur), instant && !from);
  }
  let segRO = null;
  function initSegs(main, prevSegs) {
    if (segRO) segRO.disconnect();
    $$('.seg', main).forEach((seg) => {
      alignSeg(seg, true, prevSegs && prevSegs[seg.getAttribute('aria-label')]);
      if (segRO) segRO.observe(seg);
    });
  }
  const collectSegs = (main) => $$('.seg', main).reduce((o, seg) => { const p = readInd($(':scope > .seg-ind', seg)); if (p) o[seg.getAttribute('aria-label')] = p; return o; }, {});

  /* ---------- 平滑展開／收合（details：grid-template-rows 0fr⇄1fr） ---------- */
  function toggleDetails(d) {
    const body = $(':scope > .dt-body', d);
    if (!body || REDUCED()) { d.open = !d.open; return; }
    clearTimeout(d._dtT);
    const done = () => { d.classList.remove('dt-anim'); };
    d.classList.add('dt-anim');
    if (!d.open || d.classList.contains('dt-closing')) {
      d.classList.remove('dt-closing');
      if (!d.open) { d.classList.add('dt-closed'); d.open = true; void body.offsetHeight; }
      d.classList.remove('dt-closed');
      d._dtT = setTimeout(done, 480);
    } else {
      d.classList.add('dt-closing', 'dt-closed');
      d._dtT = setTimeout(() => { d.open = false; d.classList.remove('dt-closing', 'dt-closed'); done(); }, 470);
    }
  }
  function initInteractions() {
    // 圖表提示框：fixed 定位並限制在視窗內，不會造成水平溢出
    const tip = document.createElement('div');
    tip.className = 'tip'; tip.id = 'tip'; tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
    let cur = null;
    const place = (x, y) => {
      const w = tip.offsetWidth, h = tip.offsetHeight, vw = document.documentElement.clientWidth;
      let l = x + 14, t = y - h - 12;
      if (l + w > vw - 8) l = x - w - 14;
      l = Math.max(8, Math.min(l, vw - w - 8));
      if (t < 8) t = y + 18;
      tip.style.left = `${Math.round(l)}px`; tip.style.top = `${Math.round(t)}px`;
    };
    const show = (el, x, y) => { if (cur !== el) { cur = el; tip.textContent = el.getAttribute('data-tip'); } tip.classList.add('show'); place(x, y); };
    const hide = () => { cur = null; tip.classList.remove('show'); };
    const tipEl = (t) => (t && t.closest ? t.closest('[data-tip]') : null);
    document.addEventListener('pointerover', (ev) => { const el = tipEl(ev.target); if (el) show(el, ev.clientX, ev.clientY); else if (cur) hide(); });
    document.addEventListener('pointermove', (ev) => { if (cur && ev.pointerType === 'mouse') place(ev.clientX, ev.clientY); });
    document.addEventListener('pointerout', (ev) => { if (!ev.relatedTarget) hide(); });
    window.addEventListener('scroll', hide, { passive: true, capture: true });

    // 點擊波紋：包在 .rpl 裡，父層不需 overflow:hidden
    const RIPPLE = '.btn:not(.off):not([disabled]), .seg button, .tabs a, .thumb, .close, .mini-btn, .cap-btn';
    document.addEventListener('pointerdown', (ev) => {
      const el = ev.target.closest && ev.target.closest(RIPPLE);
      if (ev.pointerType !== 'mouse') { const t = tipEl(ev.target); if (t) show(t, ev.clientX, ev.clientY); }
      if (!el || REDUCED() || ev.button > 0) return;
      let w = Array.from(el.children).find((c) => c.classList.contains('rpl'));
      if (!w) { w = document.createElement('span'); w.className = 'rpl'; w.setAttribute('aria-hidden', 'true'); el.appendChild(w); }
      const r = el.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2;
      const i = document.createElement('i');
      i.style.cssText = `width:${d}px;height:${d}px;left:${ev.clientX - r.left - d / 2}px;top:${ev.clientY - r.top - d / 2}px`;
      w.appendChild(i);
      setTimeout(() => i.remove(), 650);
    });

    // 縮圖載入失敗：顯示替代文字；燈箱大圖先退回 mqdefault，仍失敗才顯示替代
    document.addEventListener('error', (ev) => {
      const t = ev.target;
      if (!(t instanceof HTMLImageElement)) return;
      if (t.hasAttribute('data-thumb')) { const b = t.closest('.thumb'); if (b) { b.classList.add('is-broken'); b.setAttribute('aria-disabled', 'true'); } }
      else if (t.classList.contains('pv-img')) { const m = t.closest('.pv-media'); if (m) m.classList.add('is-broken'); }
      else if (t.id === 'lb-img') {
        if (t.dataset.fallback && t.src !== t.dataset.fallback) t.src = t.dataset.fallback;
        else $('#lb-media').classList.add('is-broken');
      }
    }, true);

    // 燈箱：Esc、點遮罩、點關閉按鈕都可關（都走反向轉場）；關閉後焦點回到縮圖
    const lb = $('#lightbox');
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && lb.open) { ev.preventDefault(); closeLightbox(); } }, true);
    lb.addEventListener('cancel', (ev) => { if (ev.cancelable) { ev.preventDefault(); closeLightbox(); } });
    lb.addEventListener('close', () => {
      clearTimeout(lbCloseTimer);
      if (lbAnim) { lbAnim.cancel(); lbAnim = null; }
      lb.classList.remove('closing');
      if (lbTrigger && document.contains(lbTrigger)) lbTrigger.focus({ preventScroll: true });
      lbTrigger = null;
    });

    // 展開區：攔截 summary 點擊（滑鼠、Enter、空白鍵都會觸發 click），改成平滑展開／收合
    document.addEventListener('click', (ev) => {
      const sm = ev.target.closest && ev.target.closest('summary');
      const d = sm && sm.parentElement;
      if (!d || d.tagName !== 'DETAILS' || !$(':scope > .dt-body', d)) return;
      ev.preventDefault();
      toggleDetails(d);
    });

    // 滑動膠囊重新對齊：視窗 resize、字體載入、分頁列尺寸變化（ResizeObserver）
    const row = $('#tabs');
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => alignTabInd(true));
      ro.observe(row);
      $$('a', row).forEach((a) => ro.observe(a));
      segRO = new ResizeObserver((ents) => ents.forEach((en) => alignSeg(en.target, true)));
    }
    window.addEventListener('resize', () => { alignTabInd(true); $$('#main .seg').forEach((s) => alignSeg(s, true)); }, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { alignTabInd(true); $$('#main .seg').forEach((s) => alignSeg(s, true)); });
  }

  /* ---------- 同步端點連線、送出、草稿事件、團隊存取碼、通知 ---------- */
  const goFormBtn = (key) => `<button type="button" class="btn" data-goform="${key}">${icon('pen')}${esc({ topic: '填選題溝通', packaging: '填換包裝說明', host: '記主持人溝通', 'promo-membership': '記推廣動作', 'promo-sms': '記短號推廣' }[key])}</button>`;
  const isLoopback = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(x.hostname); } catch (e) { return false; } };
  const epUrl = (params) => SY.endpoint + (SY.endpoint.includes('?') ? '&' : '?') + new URLSearchParams(params).toString();
  // 同步端點（Apps Script）逾時：ping／list／POST 一律 30 秒（正式 Apps Script 冷啟動實測可達 9.5–64 秒）
  const SYNC_TIMEOUT_MS = 30000;
  const SYNC_RETRY_DELAY_MS = 1200;   // GET 讀取自動重試前的等待
  const SYNC_GET_RETRIES = 1;         // GET 讀取最多自動重試 1 次；POST 一律不自動重送
  // 錯誤分類：timeout（逾時中止）、network（fetch 丟出 TypeError／網路中斷）、http（附 status）、bad（回應不是 JSON）
  const syncErr = (kind, extra) => Object.assign(new Error('sync:' + kind), { kind }, extra || {});
  async function fetchJSON(url, init, ms) {
    const ac = window.AbortController ? new AbortController() : null;
    let timedOut = false;
    const t = setTimeout(() => { timedOut = true; if (ac) ac.abort(); }, ms || SY.timeout || SYNC_TIMEOUT_MS);
    let r;
    try {
      r = await fetch(url, Object.assign({ cache: 'no-store', redirect: 'follow', signal: ac ? ac.signal : undefined }, init || {}));
    } catch (e) {
      clearTimeout(t);
      throw syncErr(timedOut || (e && e.name === 'AbortError') ? 'timeout' : 'network');
    }
    try {
      if (!r.ok) throw syncErr('http', { status: r.status });
      try { return await r.json(); } catch (e) { throw syncErr(timedOut || (e && e.name === 'AbortError') ? 'timeout' : (e instanceof TypeError ? 'network' : 'bad')); }
    } finally { clearTimeout(t); }
  }
  // 只有逾時、暫時性網路錯誤、5xx 才值得重試；業務錯誤（ok !== true）與 4xx 不重試
  const retryable = (e) => !!e && (e.kind === 'timeout' || e.kind === 'network' || (e.kind === 'http' && e.status >= 500));
  function loadLocal() {
    let raw = {};
    try { raw = JSON.parse(lsGet(LS.local) || '{}') || {}; } catch (e) { raw = {}; }
    Object.keys(SHEET).forEach((k) => { SY.local[k] = (Array.isArray(raw[k]) ? raw[k] : []).filter((r) => r && r.id).map((r) => normRec(k, r, 'local')); });
    bump();
  }
  function saveLocal(kind, rec) {
    let raw = {};
    try { raw = JSON.parse(lsGet(LS.local) || '{}') || {}; } catch (e) { raw = {}; }
    raw[kind] = [rec].concat(Array.isArray(raw[kind]) ? raw[kind] : []).slice(0, 200);
    return lsSet(LS.local, JSON.stringify(raw));
  }
  // 讀 sync-config.json（只有公開欄位）＋ ?sync= 測試覆寫（只限本機回環位址）
  function syncSetup(cfg) {
    const c = cfg && typeof cfg === 'object' ? cfg : {};
    let ep = typeof c.endpoint === 'string' ? c.endpoint.trim() : '';
    if (ep && !/^https:\/\/[^\s"'<>]+$/i.test(ep)) ep = '';   // 正式端點只接受 https
    SY.fallback = c.local_dev_fallback !== false;
    SY.limit = Math.max(1, Math.min(500, parseInt(c.list_limit, 10) || 200));
    const q = new URLSearchParams(location.search).get('sync');
    if (q && isLoopback(q)) { ep = q; SY.test = true; }
    SY.endpoint = ep;
    // 逾時固定 30 秒；只有本機回環測試覆寫（?sync=127.0.0.1…）時才接受 ?synctimeout= 縮短，正式頁不受網址參數影響
    SY.timeout = SYNC_TIMEOUT_MS;
    SY.retryDelay = SYNC_RETRY_DELAY_MS;
    if (SY.test) {
      const st = parseInt(new URLSearchParams(location.search).get('synctimeout'), 10);
      if (st >= 100 && st <= SYNC_TIMEOUT_MS) SY.timeout = st;
    }
    try { Object.defineProperty(window, '__kxSyncTimeoutMs', { configurable: true, get: () => SY.timeout }); } catch (e) { /* 唯讀檢查用，失敗不影響頁面 */ }
    if (!ep) { SY.mode = SY.fallback ? 'local' : 'off'; if (SY.fallback) loadLocal(); }
    else SY.mode = 'checking';
    bump();
  }
  async function syncList() {
    const L = await fetchJSON(epUrl({ action: 'list', limit: SY.limit }), null, SY.timeout);
    if (!L || L.ok !== true || !L.sheets) throw syncErr('business');
    Object.keys(SHEET).forEach((k) => {
      const arr = L.sheets[SHEET[k]];
      SY.remote[k] = (Array.isArray(arr) ? arr : []).filter((r) => r && r.id).map((r) => normRec(k, r, 'saved'));
    });
  }
  // GET 連線流程（ping → list，只讀）：逾時／網路中斷／5xx 時自動重試 1 次（等約 1.2 秒），兩次都失敗才顯示連線失敗
  async function syncConnect() {
    if (SY.mode !== 'checking' || SY.connecting) return;
    SY.connecting = true;
    SY.retrying = false;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const p = await fetchJSON(epUrl({ action: 'ping' }), null, SY.timeout);
          if (!p || p.ok !== true) throw syncErr('business');
          await syncList();
          SY.mode = SY.test ? 'test' : 'cloud';
          break;
        } catch (e) {
          if (attempt >= SYNC_GET_RETRIES || !retryable(e)) { SY.mode = 'fail'; break; }
          SY.retrying = true;
          renderSyncBar();
          await new Promise((res) => setTimeout(res, SY.retryDelay));
        }
      }
    } finally {
      SY.connecting = false;
      SY.retrying = false;
    }
    bump();
    refreshData();
  }
  // 連線失敗後的「重試連線」：只重新執行 GET 連線流程，不送任何 POST
  function syncRetry() {
    if (SY.mode !== 'fail' || !SY.endpoint || SY.connecting) return;
    SY.mode = 'checking';
    bump();
    refreshData();
    syncConnect();
  }

  /* ---- 狀態列（頁首膠囊）與資料來源列 ---- */
  function renderSyncBar() {
    const m = modeInfo();
    const pill = $('#sync-pill');
    if (pill) {
      pill.className = `sync-pill is-${SY.mode}`; pill.innerHTML = `<i class="sp-dot" aria-hidden="true"></i><span>${esc(m.pill)}</span>`; pill.title = m.line;
      // 連線失敗才出現「重試連線」按鈕（沿用頁首 cap-btn 樣式）；點了只重跑 GET 連線流程
      let rb = $('#sync-retry');
      if (SY.mode === 'fail' && SY.endpoint) {
        if (!rb) {
          rb = document.createElement('button');
          rb.type = 'button'; rb.id = 'sync-retry'; rb.className = 'cap-btn';
          rb.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M16 10a6 6 0 1 1-1.8-4.3"/><path d="M16 4v3.5h-3.5"/></svg><span>重試連線</span>';
          rb.addEventListener('click', syncRetry);
          pill.insertAdjacentElement('afterend', rb);
        }
      } else if (rb) rb.remove();
    }
    const has = !!lsGet(LS.code);
    const t = $('#code-btn-t');
    if (t) t.innerHTML = `團隊存取碼<span class="cap-st${has ? ' on' : ''}">${has ? '已設定' : '未設定'}</span>`;
  }
  // 資料來源列：「表單回覆」改成頁內填寫的實際連線狀態（本機預覽／正常／測試端點／資料中斷）
  function srcList() {
    const m = modeInfo();
    return D.sources.map((s) => (s.key === 'forms' ? Object.assign({}, s, { label: '頁內填寫', state: m.src, last_et: null, detail: m.line, time_text: m.srcTime }) : s));
  }
  function refreshData() {
    renderSyncBar();
    if (!D) return;
    renderHealth();
    if ($('#main') && $('#main').children.length) swapMain('data');
  }

  /* ---- 欄位錯誤（只改該欄位的 DOM，不重繪，焦點不跑掉） ---- */
  function setFieldErr(key, f, msg) {
    FE[key] = FE[key] || {};
    if (msg) FE[key][f] = msg; else delete FE[key][f];
    const form = document.querySelector(`form[data-form="${key}"]`);
    const box = form && form.querySelector(`[data-fld="${f}"]`);
    if (!box) return;
    box.classList.toggle('has-err', !!msg);
    const p = box.querySelector('.fld-err');
    if (p) p.textContent = msg || '';
    $$('[data-f]', box).forEach((el) => { if (el.type !== 'radio' && el.type !== 'checkbox') { if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); } });
  }
  function setFormErr(key, msg) {
    FE[key] = FE[key] || {};
    if (msg) FE[key]._form = msg; else delete FE[key]._form;
    const p = document.querySelector(`#ifx-${key} .ifx-form-err`);
    if (p) { p.textContent = msg || ''; p.classList.toggle('on', !!msg); }
  }
  function refreshCard(key, focusSel) {
    const old = document.getElementById('ifx-' + key);
    if (!old) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = CARDS[key]().trim();
    old.replaceWith(tpl.content.firstElementChild);
    if (focusSel) { const el = document.querySelector(`#ifx-${key} ${focusSel}`); if (el) el.focus({ preventScroll: true }); }
  }
  const TEXT_F = ['topic_title', 'notes', 'episodes', 'summary', 'next_step', 'link'];
  function onFormInput(ev) {
    const el = ev.target;
    const form = el && el.closest && el.closest('form[data-form]');
    if (!form || !el.dataset.f) return;
    const key = form.dataset.form, f = el.dataset.f, d = draft(key);
    if (el.type === 'checkbox') {
      const list = f === 'items' ? OPT.promoGeneral.concat(OPT.promoSms) : OPT.pkActions;
      let set = new Set(d[f] || []);
      if (el.checked) set.add(el.value); else set.delete(el.value);
      // 「維持原包裝」與換縮圖／換標題／A/B 互斥
      if (key === 'packaging' && el.checked) {
        if (el.value === '維持原包裝') set = new Set(['維持原包裝']); else set.delete('維持原包裝');
        $$('input[data-f="actions"]', form).forEach((x) => { x.checked = set.has(x.value); });
      }
      d[f] = list.filter((x) => set.has(x));
      setFieldErr(key, f, '');
      return;
    }
    if (el.type === 'radio') { if (!el.checked) return; d[f] = el.value; }
    else d[f] = el.value;
    if (TEXT_F.includes(f)) {
      const bad = EMAIL_UI.test(el.value);
      const linkBad = f === 'link' && el.value.trim() && !safeHttp(el.value) && ev.type === 'change';
      setFieldErr(key, f, bad ? EMAIL_MSG : linkBad ? '連結只接受 http 或 https 開頭的網址' : '');
    } else setFieldErr(key, f, '');
    if (key === 'topic' && f === 'method') {
      d.communicated = COMM_METHODS.includes(el.value);
      const sw = form.querySelector('[data-switch="communicated"]');
      if (sw) sw.setAttribute('aria-checked', d.communicated ? 'true' : 'false');
    }
    if (f === 'channel' && ev.type === 'change') {
      if (key === 'topic') { const c = chan(el.value); const h = form.querySelector('[data-mgr]'); if (h) h.textContent = c ? `負責經理：${c.manager}` : '選了頻道會顯示負責經理'; }
      if (key === 'packaging') { d.video_id = ''; refreshCard(key, '[data-f="channel"]'); }
      if (key === 'host') { d.episodes = ''; refreshCard(key, '[data-f="channel"]'); }
    }
    if (key === 'packaging' && f === 'video_id' && ev.type === 'change') refreshCard(key, '[data-f="video_id"]');
  }
  function toggleSwitch(btn) {
    const form = btn.closest('form[data-form]');
    const key = form.dataset.form, d = draft(key);
    d.communicated = !d.communicated;
    btn.setAttribute('aria-checked', d.communicated ? 'true' : 'false');
    if (d.communicated && !COMM_METHODS.includes(d.method)) d.method = '電話';
    if (!d.communicated && COMM_METHODS.includes(d.method)) d.method = '未溝通';
    $$('input[data-f="method"]', form).forEach((x) => { x.checked = x.value === d.method; });
    setFieldErr(key, 'method', '');
  }
  function toggleChip(btn) {
    const form = btn.closest('form[data-form]');
    const key = form.dataset.form, d = draft(key), t = btn.dataset.chip;
    let toks = tokensOf(d.episodes);
    toks = toks.includes(t) ? toks.filter((x) => x !== t) : toks.concat(t);
    d.episodes = toks.join('；').slice(0, 200);
    const inp = form.querySelector('[data-f="episodes"]');
    if (inp) inp.value = d.episodes;
    btn.setAttribute('aria-pressed', toks.includes(t) ? 'true' : 'false');
  }

  /* ---- 驗證並組出要寫入的紀錄（欄位＝試算表表頭） ---- */
  function collect(key) {
    const kind = kindOf(key), d = draft(key), c = chan(chOf(key));
    const errs = {}, T = (v) => String(v || '').trim();
    if (!c) errs.channel = '請先選擇頻道';
    let rec;
    if (kind === 'topic') {
      if (!d.method) errs.method = '請選溝通方式';
      rec = { date_et: etToday(), channel: c && c.name, manager: c && c.manager, communicated: d.communicated ? '是' : '否', method: d.method || '', result: d.result || '', topic_title: T(d.topic_title), notes: T(d.notes) };
    } else if (kind === 'packaging') {
      const e = d.video_id && D.episodes.find((x) => x.id === d.video_id);
      if (!e) errs.video_id = '請選擇單集';
      if (!(d.actions || []).length) errs.actions = '至少勾一項處理';
      if (!d.reason) errs.reason = '請選原因';
      rec = { date_et: etToday(), channel: c && c.name, video_id: e ? vidOf(e) : '', episode_title: e ? short(e.title, 200) : '', actions: (d.actions || []).join('、'), reason: d.reason || '', notes: T(d.notes) };
    } else if (kind === 'host') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.comm_date_et || '')) errs.comm_date_et = '請選溝通日期';
      if (!d.method) errs.method = '請選溝通方式';
      if (!T(d.summary)) errs.summary = '請寫重點摘要';
      rec = { comm_date_et: d.comm_date_et || '', channel: c && c.name, method: d.method || '', episodes: T(d.episodes), summary: T(d.summary), host_reaction: d.host_reaction || '', adopted: d.adopted || '', next_step: T(d.next_step) };
    } else {
      if (!d.target) errs.target = '請選推廣對象';
      if (!(d.items || []).length) errs.items = '至少勾一個推廣項目';
      const link = T(d.link);
      if (link && !safeHttp(link)) errs.link = '連結只接受 http 或 https 開頭的網址';
      rec = { date_et: etToday(), channel: c && c.name, target: d.target || '', items: (d.items || []).join('、'), link: safeHttp(link), notes: T(d.notes) };
    }
    TEXT_F.forEach((f) => { if (EMAIL_UI.test(String(d[f] || ''))) errs[f] = EMAIL_MSG; });
    const signer = lsGet(LS.signer) || '';
    rec.submitted_by = D.managers.includes(signer) ? signer : '';
    return { errs, rec, kind };
  }
  function clearDraft(key) {
    const d = draft(key);
    const keepCh = d.channel;
    delete F[key];
    const n = draft(key);
    n.channel = keepCh;   // 連續記同一台時不用重選頻道
  }
  async function submitForm(key) {
    if (FS[key] === 'sending') return;
    const { errs, rec, kind } = collect(key);
    FE[key] = Object.assign({}, errs);
    if (Object.keys(errs).length) {
      FE[key]._form = Object.values(errs).includes(EMAIL_MSG) ? '有欄位含電子郵件，公開頁面不能送出個資，請改掉後再送出。' : '還有欄位沒填好，請看紅字提示。';
      refreshCard(key);
      const first = document.querySelector(`#ifx-${key} .has-err [data-f]`);
      if (first) first.focus({ preventScroll: false });
      return;
    }
    if (SY.mode === 'checking') { setFormErr(key, '還在連線同步端點，請幾秒後再送出（表單內容已保留）。'); return; }
    if (SY.mode === 'fail' || SY.mode === 'off') { setFormErr(key, `${modeInfo().pill}，這筆沒有送出（表單內容已保留）。`); toast(`${modeInfo().pill}，這筆沒有送出`, 'err'); return; }
    if (SY.mode === 'local') {
      const raw = Object.assign({}, rec, { id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, submitted_at_et: etStamp() });
      if (!saveLocal(kind, raw)) { setFormErr(key, '這個瀏覽器不允許本機儲存，這筆沒有存下來（表單內容已保留）。'); return; }
      SY.local[kind].unshift(normRec(kind, raw, 'local'));
      SY.fresh.add(raw.id); SY.animOnce.add(raw.id);
      clearDraft(key); FE[key] = {};
      bump(); refreshData();
      toast('已存在這台電腦的瀏覽器（僅存本機，尚未同步雲端試算表）', 'local');
      focusSubmit(key);
      return;
    }
    const code = lsGet(LS.code);
    if (!code) {
      setFormErr(key, '請先在頁面上方「團隊存取碼」輸入存取碼，再送出（表單內容已保留）。');
      openCodePanel();
      return;
    }
    // 樂觀更新：先放進畫面（送出中），寫入成功再換成伺服器回傳的正式紀錄
    const tmpId = `tmp-${Date.now().toString(36)}`;
    SY.pending[kind].unshift(normRec(kind, Object.assign({}, rec, { id: tmpId, submitted_at_et: etStamp() }), 'pending'));
    SY.fresh.add(tmpId); SY.animOnce.add(tmpId);
    FS[key] = 'sending';
    bump(); refreshData();
    // POST 只送一次、絕不自動重送：Apps Script 可能已寫入但回應慢，重送會產生重複列
    let res = null, postErr = null;
    try {
      res = await fetchJSON(SY.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ code, sheet: SHEET[kind], record: rec }) }, SY.timeout);
    } catch (e) { postErr = e || syncErr('network'); }
    // 逾時／網路中斷／5xx／回應無法解讀：請求可能已到達伺服器，無法確認是否已寫入
    const unsure = !!postErr && !(postErr.kind === 'http' && postErr.status < 500);
    SY.pending[kind] = SY.pending[kind].filter((r) => r.id !== tmpId);
    SY.fresh.delete(tmpId);
    FS[key] = '';
    if (res && res.ok === true && res.record && res.record.id) {
      SY.remote[kind].unshift(normRec(kind, res.record, 'saved'));
      SY.fresh.add(res.record.id);
      clearDraft(key); FE[key] = {};
      toast(SY.test ? '已送出到測試同步端點（非正式雲端）' : '已存到 Google 試算表', 'ok');
    } else {
      const msg = unsure
        ? `${postErr.kind === 'timeout' ? '送出逾時' : '送出時連線中斷'}，無法確認是否已寫入。請先重新整理頁面，確認試算表裡是否已有這筆，再決定要不要重新送出（表單內容已保留）。`
        : postErr ? '送出失敗，同步端點拒絕這筆請求，請稍後再試（表單內容已保留）。'
        : (res && res.error) || '送出失敗，請稍後再試（表單內容已保留）。';
      FE[key] = { _form: msg };
      if (res && res.error_code === 'bad_code') FE[key]._code = true;
      toast(unsure ? '無法確認是否已寫入，請先重新整理確認' : res && res.error_code === 'bad_code' ? '團隊存取碼不正確，這筆沒有送出' : '這筆沒有送出', 'err');
    }
    bump(); refreshData();
    focusSubmit(key);
  }
  function focusSubmit(key) { const b = document.querySelector(`#ifx-${key} [data-submit]`); if (b) b.focus({ preventScroll: true }); }

  /* ---- 捲動聚焦互動卡（快速入口、「填說明」、頁首按鈕） ---- */
  function focusForm(key, sel) {
    const card = document.getElementById('ifx-' + key);
    if (!card) return;
    if (!card.open) { card.open = true; FOPEN[key] = true; }
    card.scrollIntoView({ behavior: REDUCED() ? 'auto' : 'smooth', block: 'start' });
    if (!REDUCED()) { card.classList.remove('is-flash'); void card.offsetWidth; card.classList.add('is-flash'); setTimeout(() => card.classList.remove('is-flash'), 1400); }
    const el = card.querySelector(sel || '[data-f]');
    if (el) el.focus({ preventScroll: true });
  }
  function goForm(key, sel) {
    const tab = FORM_TAB[key];
    FOPEN[key] = true;
    if (S.tab === tab) { if (S.ep) go({ ep: '' }); refreshCard(key); requestAnimationFrame(() => focusForm(key, sel)); return; }
    pendingForm = { key, sel };
    go({ tab, ep: '' });
  }
  function fillPackaging(id) {
    const e = D.episodes.find((x) => x.id === id);
    if (!e) return;
    const d = draft('packaging');
    d.channel = e.channel_key; d.video_id = e.id;
    if (FE.packaging) { delete FE.packaging.channel; delete FE.packaging.video_id; }
    lastTrigger = null;   // 從單集詳情來的：關閉對話框後不要把焦點拉回原按鈕
    goForm('packaging', 'input[data-f="actions"]');
  }

  /* ---- 團隊存取碼（只存在這台電腦的瀏覽器；password 欄位，不顯示明碼） ---- */
  function openCodePanel() {
    const p = $('#code-panel'), b = $('#code-btn');
    if (!p || !p.hidden) { const i = $('#code-in'); if (i) i.focus(); return; }
    clearTimeout(p._t);
    p.hidden = false; b.setAttribute('aria-expanded', 'true');
    $('#code-in').value = '';
    $('#code-in').placeholder = lsGet(LS.code) ? '已設定（輸入新的存取碼可更換）' : '輸入團隊存取碼';
    $('#code-signer').value = lsGet(LS.signer) || '';
    $('#code-msg').textContent = '';
    void p.offsetWidth; p.classList.add('is-open');
    $('#code-in').focus();
  }
  function closeCodePanel(refocus) {
    const p = $('#code-panel'), b = $('#code-btn');
    if (!p || p.hidden) return;
    p.classList.remove('is-open'); b.setAttribute('aria-expanded', 'false');
    p._t = setTimeout(() => { p.hidden = true; }, REDUCED() ? 0 : 220);
    if (refocus) b.focus();
  }
  function initCodeCap() {
    const sel = $('#code-signer');
    if (sel) sel.innerHTML = '<option value="">不署名</option>' + D.managers.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
    $('#code-btn').addEventListener('click', () => ($('#code-panel').hidden ? openCodePanel() : closeCodePanel()));
    $('#code-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = $('#code-in').value.trim();
      const sg = $('#code-signer').value;
      lsSet(LS.signer, D.managers.includes(sg) ? sg : '');
      if (v) {
        if (v.length > 64) { $('#code-msg').textContent = '存取碼太長了'; return; }
        lsSet(LS.code, v);
      }
      $('#code-in').value = '';
      renderSyncBar();
      Object.keys(FE).forEach((k) => { if (FE[k] && FE[k]._code) setFormErr(k, '已更新存取碼，請再按一次送出。'); });
      toast(v ? '團隊存取碼已存在這台電腦的瀏覽器' : (lsGet(LS.code) ? '署名已更新' : '還沒有輸入存取碼'), v || lsGet(LS.code) ? 'ok' : 'pending');
      closeCodePanel(true);
    });
    $('#code-clear').addEventListener('click', () => {
      lsSet(LS.code, ''); lsSet(LS.signer, '');
      $('#code-in').value = ''; $('#code-signer').value = '';
      renderSyncBar();
      toast('已清除這台電腦上的團隊存取碼', 'pending');
      closeCodePanel(true);
    });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('#code-panel').hidden) { ev.preventDefault(); closeCodePanel(true); } });
    document.addEventListener('pointerdown', (ev) => { if (!$('#code-panel').hidden && !ev.target.closest('#code-cap')) closeCodePanel(false); });
  }

  /* ---- 通知（右下；青檸＝成功、柔粉＝進行中、暖橘＝僅存本機、紅字＝錯誤） ---- */
  function toast(msg, tone) {
    const box = $('#toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = `toast t-${tone || 'ok'}`;
    el.setAttribute('role', tone === 'err' ? 'alert' : 'status');
    el.innerHTML = `<i class="toast-dot" aria-hidden="true"></i><span class="toast-msg">${esc(msg)}</span><button type="button" class="toast-x" aria-label="關閉通知">✕</button>`;
    box.appendChild(el);
    while (box.children.length > 3) box.firstElementChild.remove();
    const kill = () => {
      if (!el.isConnected || el.classList.contains('out')) return;
      if (REDUCED() || !el.animate) { el.remove(); return; }
      el.classList.add('out');
      const a = el.animate([{ opacity: 1, transform: 'translate3d(0, 0, 0)' }, { opacity: 0, transform: 'translate3d(0, 8px, 0) scale(.98)' }], { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
      a.onfinish = () => el.remove();
    };
    el.querySelector('.toast-x').addEventListener('click', kill);
    setTimeout(kill, tone === 'err' ? 7000 : 4600);
  }

  function initForms() {
    document.addEventListener('input', onFormInput);
    document.addEventListener('change', onFormInput);
    document.addEventListener('submit', (ev) => {
      const form = ev.target.closest && ev.target.closest('form[data-form]');
      if (!form) return;
      ev.preventDefault();
      submitForm(form.dataset.form);
    });
    document.addEventListener('click', (ev) => {
      const sw = ev.target.closest('[data-switch]');
      if (sw) { toggleSwitch(sw); return; }
      const chip = ev.target.closest('[data-chip]');
      if (chip) { toggleChip(chip); return; }
      const gf = ev.target.closest('[data-goform]');
      if (gf) { ev.preventDefault(); goForm(gf.dataset.goform); return; }
      const fp = ev.target.closest('[data-fill-pk]');
      if (fp) { ev.preventDefault(); fillPackaging(fp.dataset.fillPk); }
    });
    // 互動卡展開／收合狀態記住（重繪後維持）
    document.addEventListener('toggle', (ev) => { const d = ev.target; if (d && d.dataset && d.dataset.ifx) FOPEN[d.dataset.ifx] = d.open; }, true);
    const box = document.createElement('div');
    box.id = 'toasts'; box.className = 'toasts'; box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
    initCodeCap();
    renderSyncBar();
  }

  /* ---------- 繪製與路由 ---------- */
  const VIEWS = { overview: viewOverview, topics: viewTopics, packaging: viewPackaging, weekly: viewWeekly, membership: viewMembership, sms: viewSms };
  let lastView = '';
  /* 分頁與模組轉場：
     tab    ＝換分頁：舊內容往反方向淡出（約 0.14 秒）→ 新內容依分頁順序從下／右（往後）或上／左（往前）滑入，區塊錯峰進場
     filter ＝換頻道：舊內容淡出並輕微上移 → 新內容淡入並輕微上滑，KPI 數字從舊值滾到新值
     pf     ＝換篩選膠囊：不淡出，膠囊底塊從舊選項彈性滑到新選項，只有清單區淡入
     load／none：首次載入（只有進場）／視窗縮放重繪（無動畫）。網址直接改（hashchange）不做淡出，立即換內容再進場。 */
  const GRID_RE = /(^|\s)(kpis|grid-2|grid-mid|grid-sup|grid-forms)(\s|$)/;
  let swapToken = 0, outAnim = null, pendingSwap = null;
  function markStagger(main, fromIdx) {
    const blocks = [];
    Array.from(main.children).forEach((el) => { if (GRID_RE.test(el.className)) blocks.push(...el.children); else blocks.push(el); });
    let start = 0;
    if (fromIdx === 'after-seg') {
      const segBlock = blocks.findIndex((b) => b.querySelector && b.querySelector('.seg'));
      start = segBlock + 1;
    }
    blocks.slice(start).forEach((el, i) => { el.classList.add('si'); el.style.setProperty('--i', Math.min(i, 10)); });
  }
  function doSwap(mode, dir, opts) {
    const main = $('#main');
    const prevNums = mode === 'filter' || mode === 'pf' || mode === 'data' ? collectNums(main) : null;
    const prevSegs = mode === 'pf' ? collectSegs(main) : null;
    if (outAnim) { outAnim.cancel(); outAnim = null; }
    main.classList.remove('animate', 'dir-fwd', 'dir-back', 'dir-soft');
    main.innerHTML = (VIEWS[S.tab] || viewOverview)();
    if (SY.animOnce.size) SY.animOnce.clear();   // 新紀錄的滑入只播一次
    // data：同步資料更新（送出、讀回）只換內容不重播進場，KPI 數字從舊值滾到新值
    const animate = mode !== 'none' && mode !== 'data' && !REDUCED();
    if (animate) {
      markStagger(main, mode === 'pf' ? 'after-seg' : 0);
      main.classList.add(mode === 'tab' ? `dir-${dir}` : 'dir-soft');
      void main.offsetWidth;   // 重新觸發動畫
      main.classList.add('animate');
      countUp(main, mode === 'tab' || mode === 'load' ? null : prevNums);
    } else if (mode === 'data' && !REDUCED()) countUp(main, prevNums);
    initSegs(main, animate ? prevSegs : null);
    if (focusAfterRender) { focusAfterRender = false; const h2 = $('#main h2'); if (h2) h2.focus({ preventScroll: !!(opts && opts.keepScroll) }); }
    if (pendingForm) { const pf = pendingForm; pendingForm = null; requestAnimationFrame(() => focusForm(pf.key, pf.sel)); }
  }
  function swapMain(mode, dir, opts) {
    const main = $('#main');
    const token = ++swapToken;
    const outMs = mode === 'tab' ? 140 : mode === 'filter' ? 120 : 0;
    if (!outMs || REDUCED() || (opts && opts.instant) || !main.animate || !main.children.length) {
      pendingSwap = null; doSwap(mode, dir, opts); return;
    }
    pendingSwap = { mode, dir, opts };
    if (outAnim) return;   // 淡出進行中：等它結束後直接換成最新狀態，不重新淡出（避免連點閃爍）
    const mobile = window.matchMedia('(max-width: 900px)').matches;
    const off = mode === 'tab' ? (dir === 'fwd' ? -1 : 1) * (mobile ? 16 : 12) : -6;
    const to = mode === 'tab' && mobile ? `translate3d(${off}px, 0, 0)` : `translate3d(0, ${off}px, 0)`;
    outAnim = main.animate([{ opacity: 1, transform: 'translate3d(0, 0, 0)' }, { opacity: 0, transform: to }], { duration: outMs, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
    outAnim.onfinish = () => {
      const p = pendingSwap; pendingSwap = null;
      if (token !== swapToken && !p) return;
      doSwap(p ? p.mode : mode, p ? p.dir : dir, p ? p.opts : opts);
    };
  }
  function render(force, opts) {
    $$('#tabs a').forEach((a) => {
      const k = a.dataset.tab;
      const q = new URLSearchParams(); q.set('tab', k); if (S.ch) q.set('ch', S.ch);
      a.setAttribute('href', '#' + q.toString());
      if (k === S.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    alignTabInd(force === true);   // 選中膠囊以 Apple 彈性曲線滑到新分頁
    $('#ch').value = S.ch;
    const key = `${S.tab}|${S.ch}|${S.tab === 'packaging' ? S.pf : ''}`;
    if (key !== lastView || force === true) {
      const [pt, pc] = lastView.split('|');
      let mode = 'none';
      if (!lastView) mode = 'load';
      else if (key !== lastView) mode = pt !== S.tab ? 'tab' : pc !== S.ch ? 'filter' : 'pf';
      const dir = TABS.indexOf(S.tab) >= TABS.indexOf(pt) ? 'fwd' : 'back';
      lastView = key;
      swapMain(mode, dir, opts);
    } else if (focusAfterRender) { focusAfterRender = false; const h2 = $('#main h2'); if (h2) h2.focus({ preventScroll: false }); }
    const cur = $('#tabs a[aria-current="page"]');
    const row = cur && cur.parentElement;
    if (row && row.scrollWidth > row.clientWidth + 1) {
      const left = Math.max(0, cur.offsetLeft - (row.clientWidth - cur.offsetWidth) / 2);
      if (row.scrollTo) row.scrollTo({ left, behavior: REDUCED() || force === true ? 'auto' : 'smooth' }); else row.scrollLeft = left;
    }
    const dlg = $('#card'), e = S.ep && D.episodes.find((x) => x.id === S.ep);
    if (e) { dlg.innerHTML = cardHtml(e); if (!dlg.open) dlg.showModal(); const b = $('.dlg-body', dlg); if (b) b.scrollTop = 0; }
    else if (dlg.open) dlg.close();
  }
  function writeHash() {
    const q = new URLSearchParams();
    if (S.tab !== 'overview') q.set('tab', S.tab);
    if (S.ch) q.set('ch', S.ch);
    if (S.ep) q.set('ep', S.ep);
    if (S.pf !== 'todo' && S.tab === 'packaging') q.set('pf', S.pf);
    const h = q.toString();
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  }
  function go(patch) { Object.assign(S, patch); writeHash(); render(); }
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    let tab = q.get('tab') || 'overview';
    tab = LEGACY[tab] || tab;
    S.tab = TABS.includes(tab) ? tab : 'overview';
    S.ch = chan(q.get('ch')) ? q.get('ch') : '';
    S.ep = q.get('ep') || '';
    S.pf = ['todo', 'low', 'all'].includes(q.get('pf')) ? q.get('pf') : 'todo';
  }
  function init() {
    readHash();
    $('#ch').innerHTML = '<option value="">全部頻道</option>' + [...D.managers, '未定'].map((m) => {
      const l = D.channels.filter((c) => (m === '未定' ? !D.managers.includes(c.manager) : c.manager === m));
      return l.length ? `<optgroup label="${esc(m)}">${l.map((c) => `<option value="${esc(c.key)}">${esc(c.name)}</option>`).join('')}</optgroup>` : '';
    }).join('');
    $('#ch').addEventListener('change', (ev) => go({ ch: ev.target.value }));
    document.addEventListener('click', (ev) => {
      const lbBtn = ev.target.closest('[data-lb]');
      if (lbBtn) { if (!lbBtn.classList.contains('is-broken')) openLightbox(lbBtn.dataset.lb, lbBtn); return; }
      if (ev.target.closest('[data-lb-close]') || ev.target === $('#lightbox')) { closeLightbox(); return; }
      const nav = ev.target.closest('#tabs a, [data-home]');
      if (nav) { ev.preventDefault(); focusAfterRender = true; go({ tab: nav.dataset.tab || 'overview', ep: '' }); return; }
      const t = ev.target.closest('[data-ep],[data-goch],[data-gotab],[data-close],[data-pf]');
      if (!t) { if (ev.target === $('#card')) go({ ep: '' }); return; }
      if (t.dataset.ep) { lastTrigger = t; go({ ep: t.dataset.ep }); }
      else if (t.dataset.gotab) { focusAfterRender = true; go({ tab: t.dataset.gotab, ch: t.dataset.tch || S.ch, ep: '' }); }
      else if (t.dataset.goch) { focusAfterRender = true; go({ ch: t.dataset.goch, tab: 'packaging', pf: 'all' }); }
      else if (t.dataset.pf) go({ pf: t.dataset.pf });
      else go({ ep: '' });
    });
    $('#card').addEventListener('close', () => {
      if (S.ep) go({ ep: '' });
      if (lastTrigger && document.contains(lastTrigger)) lastTrigger.focus();
    });
    window.addEventListener('hashchange', () => { readHash(); render(false, { instant: true }); });
    let lastW = window.innerWidth, timer = null;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (Math.abs(window.innerWidth - lastW) > 40) { lastW = window.innerWidth; render(true); } }, 200);
    });
    initInteractions();
    initForms();
    renderHealth(); renderAlerts(); render();
    setInterval(renderAlerts, 60000);
    syncConnect();
  }
  // 頁面資料與同步設定一起讀；同步設定讀不到就當作「本機預覽模式」（不影響其他內容）
  const cfgP = fetch('sync-config.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  fetch('data/data.json?t=' + Date.now(), { cache: 'no-store' })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((d) => cfgP.then((cfg) => { D = d; syncSetup(cfg); init(); }))
    .catch(() => {
      $('#health').innerHTML = `<span class="health-title">資料來源</span>${badge('資料中斷', 'outage')}`;
      $('#fresh').textContent = '資料更新：資料中斷';
      $('#main').innerHTML = '<div class="alert outage" role="alert"><div><b>資料中斷</b>：讀不到頁面資料，所有數字暫不顯示。請稍後重新整理。</div></div>';
    });
})();
