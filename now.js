/* 「近期要抓」分頁
 * 1. 抓 Leek Duck 的團戰／火箭隊／田野調查／蛋／活動時程（經 ScrapedDuck，每天更新）
 * 2. 比對 TYPE_ROSTERS（主力）、TYPE_ATTACKERS（打手榜）、MAX_RANK（極巨榜）
 * 3. 只留下 PVE 用得到的，依用途排序
 * 與 index.html 共用 owned / toggleOwned / openPokemonModal 等。 */
(function () {
  const BASE = 'https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data/';
  const FILES = ['events', 'raids', 'rocketLineups', 'research', 'eggs'];
  const CACHE = 'pogo-now-cache-v1', TTL = 60 * 60 * 1000, DAY = 86400000, AHEAD = 45 * DAY;
  const POOL_RANK = 15; // 打手榜前幾名算「強力打手」

  /* ---------- 圖鑑 ---------- */
  const SP = [null, ...SPECIES_RAW.split('|').map(s => { const [en, zh, p] = s.split('~'); return { en, zh, p: +p || 0 }; })];
  const norm = s => s.toLowerCase().replace(/[^a-z0-9♀♂]/g, '');
  const EN2DEX = {};
  SP.forEach((s, i) => { if (s) EN2DEX[norm(s.en)] = i; });
  const line = d => { const out = []; while (d && SP[d]) { out.push(d); d = SP[d].p; } return out; }; // 自己＋所有進化前
  const FORM_ZH = { Galarian: '迦勒爾', Alolan: '阿羅拉', Hisuian: '洗翠', Paldean: '帕底亞', Therian: '靈獸', Origin: '起源' };
  const FORM_RE = /\b(Galarian|Alolan|Hisuian|Paldean|Therian|Origin)\b/;
  const FORM_OF_SPRITE = { 10019: 'Therian', 10020: 'Therian', 10021: 'Therian', 10249: 'Therian', 10245: 'Origin', 10246: 'Origin', 10007: 'Origin', 10169: 'Galarian', 10177: 'Galarian' };
  const FORM_SPRITE = { '554Galarian': 10176 };
  const isMega = p => p.variant === 'mega' || /^(超級|原始)/.test(p.name);

  // 所有值得抓的目標：名稱 → { p, form, shadow, uses }
  const TARGETS = new Map();
  function addUse(p, use) {
    let t = TARGETS.get(p.name);
    if (!t) TARGETS.set(p.name, t = { p, form: FORM_OF_SPRITE[p.spriteId] || '', shadow: p.variant === 'shadow', uses: [] });
    t.uses.push(Object.assign({ p }, use));
  }
  TYPE_ROSTERS.forEach(r => {
    const top = r.isTop6 ? 8 : 0;
    addUse(r.lead, { r, tier: 0, idx: -1, score: 100 + top, text: r.name + '隊長' });
    r.members.forEach((m, i) => addUse(m, { r, tier: 0, idx: i, score: 90 - i + top, text: r.name + '主力' }));
    const lanes = atkLanes(r.id), a = TYPE_ATTACKERS[r.id] || {};
    [...(a.m || []), ...(a.n || [])].forEach(m => {
      const civ = lanes.civ.includes(m);
      if (!civ && !lanes.inv.includes(m) && m.rank > POOL_RANK) return;
      addUse(m, { r, tier: civ ? 2 : 1, idx: 300, score: (civ ? 40 : 60) - Math.min(m.rank, 38) + top / 2, text: `${r.name}第 ${m.rank}` });
    });
  });
  TARGETS.forEach(t => {
    t.uses.sort((a, b) => b.score - a.score);
    t.tier = Math.min(...t.uses.map(u => u.tier));
    t.score = t.uses[0].score + Math.min(t.uses.length - 1, 4) * 3;
  });
  const TIERS = [
    { label: '👑 陣容主力', cls: 'border-amber-400/50 bg-amber-400/15 text-amber-300' },
    { label: '💪 強力打手', cls: 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-300' },
    { label: '🌱 平民先用', cls: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300' }
  ];

  // 抓到 c 之後能練成哪些目標（陣容／打手榜）
  function targetsOf(c) {
    const out = [];
    TARGETS.forEach(t => {
      if (t.shadow === !!c.shadow && t.form === (c.form || '') && line(t.p.dexId).includes(c.dex)) out.push(t);
    });
    return out.sort((a, b) => a.tier - b.tier || b.score - a.score);
  }
  // 極巨榜（與 max.html 同一份資料），只取 A 級以上
  function maxTargets(dex, giga) {
    const by = new Map();
    Object.entries(MAX_RANK).forEach(([type, rows]) => rows.forEach(([grade, name, kind]) => {
      if (!['SS', 'S', 'A'].includes(grade) || (kind === 'G') !== giga) return;
      const key = Object.keys(MAX_DEX).find(k => name.startsWith(k));
      if (!key || !line(MAX_DEX[key]).includes(dex)) return;
      const label = (giga ? '超極巨' : '極巨') + key;
      if (!by.has(key)) by.set(key, { max: true, name: label, dex: MAX_DEX[key], uses: [] });
      by.get(key).uses.push({ text: `${type}系 ${grade} 級`, g: ['SS', 'S', 'A'].indexOf(grade) });
    }));
    return [...by.values()].map(t => {
      t.uses.sort((a, b) => a.g - b.g);
      return Object.assign(t, { tier: t.uses[0].g === 0 ? 1 : 2, score: 58 - t.uses[0].g * 12 });
    });
  }

  /* ---------- 解析來源 ---------- */
  // 時間字串沒有 Z 的是當地時間，瀏覽器會照當地時區解讀
  const ts = s => (s ? new Date(s).getTime() : null);
  function parseMon(o) {
    const img = decodeURIComponent((o.image || '').split('/').pop());
    const m = img.match(/^pm(\d+)\b/) || img.match(/pokemon_icon_(\d+)/) || img.match(/poke_capture_(\d+)/);
    const name = o.name.replace(/^(Shadow|Mega|Primal)\s+/g, '').replace(/\s+[XY]$/, '');
    const f = o.name.match(FORM_RE);
    const dex = m ? +m[1] : EN2DEX[norm(name.replace(FORM_RE, '').replace(/\(.*?\)/g, ''))];
    // 特殊服裝的寶可夢多半不能進化，也不是打手，不列入
    if (!dex || !SP[dex] || /wearing|attire|costume/i.test(o.name)) return null;
    return { dex, form: f ? f[1] : '', shadow: /^Shadow /.test(o.name) };
  }
  const fromExtra = x => Array.isArray(x) ? { dex: x[0], form: x[1] } : { dex: x, form: '' };

  const TASK_RULES = [
    [/^Catch a Dragon-type Pokémon$/, () => '抓 1 隻龍系'],
    [/^Catch (\d+) different species of Pokémon$/, m => `抓 ${m[1]} 種不同寶可夢`],
    [/^Catch (\d+) (\w+)-type Pokémon$/, m => `抓 ${m[1]} 隻${(GRUNT_LINES[m[2].toLowerCase()] || [m[2]])[0]}系`],
    [/^Catch (\d+) Pokémon with Weather Boost$/, m => `抓 ${m[1]} 隻天氣加成的寶可夢`],
    [/^Catch (\d+) Pokémon$/, m => `抓 ${m[1]} 隻寶可夢`],
    [/^Make (\d+) (Nice|Great|Excellent)( Curveball)? Throws?( in a row)?$/, m => `${m[4] ? '連續' : ''}投出 ${m[1]} 次 ${m[2]}${m[3] ? ' 曲球' : ''}`],
    [/^Make (\d+) Curveball Throws$/, m => `投出 ${m[1]} 次曲球`],
    [/^Spin (\d+) PokéStops or Gyms$/, m => `轉 ${m[1]} 個補給站或道館`],
    [/^Win a three-star raid or higher$/, () => '贏 1 場三星以上團戰'],
    [/^Win a raid$/, () => '贏 1 場團戰'], [/^Win (\d+) raids$/, m => `贏 ${m[1]} 場團戰`],
    [/^Explore (\d+) km$/, m => `走 ${m[1]} 公里`],
    [/^Hatch an Egg$/, () => '孵 1 顆蛋'], [/^Hatch (\d+) Eggs$/, m => `孵 ${m[1]} 顆蛋`],
    [/^Take a snapshot of a wild Pokémon$/, () => '拍 1 張野生寶可夢'],
    [/^Evolve a Pokémon$/, () => '進化 1 隻寶可夢'],
    [/^Power up Pokémon (\d+) times$/, m => `強化寶可夢 ${m[1]} 次`],
    [/^Earn (\d+) Cand(?:y|ies) walking with your buddy$/, m => `和夥伴走路拿 ${m[1]} 顆糖果`],
    [/^Send (\d+) Gifts and add a sticker to each$/, m => `送 ${m[1]} 份附貼紙的禮物`],
    [/^Send (\d+) Gifts to friends$/, m => `送好友 ${m[1]} 份禮物`],
    [/^Trade a Pokémon$/, () => '交換 1 次寶可夢'],
    [/^Defeat a Team GO Rocket Grunt$/, () => '打贏 1 個火箭隊手下']
  ];
  function taskZh(t) {
    t = t.replace(/<[^>]*>/g, '').replace(/&nbsp;| /g, ' ').trim();
    for (const [re, fn] of TASK_RULES) { const m = t.match(re); if (m) return fn(m); }
    return t;
  }

  // 全部整理成 { kind, label, note, start, end, mon, targets }
  function buildSources(D, now) {
    const out = [], unknown = [], skip = [];
    const add = (kind, label, mon, o = {}) => {
      if (!mon) return;
      const targets = o.targets || targetsOf(mon);
      if (targets.length) out.push(Object.assign({ kind, label, mon, targets, start: null, end: null }, o));
    };
    const live = D.events.map(e => Object.assign({}, e, { s: ts(e.start), e: ts(e.end) })).filter(e => e.s && e.e && e.e > now && e.s < now + AHEAD);
    const hours = live.filter(e => e.eventType === 'raid-hour');
    const timedRaids = new Set();

    live.forEach(e => {
      const x = e.extraData || {}, t = { start: e.s, end: e.e }, ex = EVENT_EXTRA[e.eventID];
      if (e.eventType === 'raid-battles' && x.raidbattles) {
        const shadow = /shadow/i.test(e.eventID + e.name);
        const label = shadow ? '暗影團戰' : /mega/i.test(e.name) ? '超級團戰' : /5-star/i.test(e.name) ? '五星團戰' : '團戰';
        x.raidbattles.bosses.forEach(b => {
          const mon = parseMon(b);
          if (!mon) return;
          mon.shadow = mon.shadow || shadow;
          if (e.s <= now) timedRaids.add(mon.dex + mon.form + mon.shadow);
          if (e.s <= now && !targetsOf(mon).length) skip.push(`${label}的${monName(mon)}`);
          const en = norm(SP[mon.dex].en);
          const hr = shadow ? null : hours.find(h => norm(h.name).includes(en) && h.s >= e.s && h.s <= e.e);
          add('raid', label, mon, Object.assign({ note: hr ? `團戰時刻 ${fmt(hr.s, true)}` : '' }, t));
        });
      } else if (e.eventType === 'raid-day') {
        const m = e.name.match(/^(?:Super )?(?:Mega )?(.+?) (?:Super )?(?:Mega )?Raid Day/);
        const dex = m && EN2DEX[norm(m[1])];
        if (dex) add('raid', '團戰日', { dex, form: '' }, t);
      } else if (e.eventType === 'max-mondays' || e.eventType === 'max-battles') {
        const m = e.name.match(/(Dynamax|Gigantamax) (.+?) (?:during|Max Battle)/);
        const dex = m && EN2DEX[norm(m[2].replace(FORM_RE, ''))];
        if (dex && !FORM_RE.test(m[2])) add('max', m[1] === 'Gigantamax' ? '超極巨對戰日' : '極巨星期一', { dex, form: '' }, Object.assign({ targets: maxTargets(dex, m[1] === 'Gigantamax') }, t));
      } else if (x.communityday && x.communityday.spawns) {
        x.communityday.spawns.forEach(b => add('wild', '社群日', parseMon(b), Object.assign({ note: '活動時段內進化可學會活動招式' }, t)));
      } else if (x.spotlight) {
        (x.spotlight.list || [x.spotlight]).forEach(b => add('wild', '聚焦時刻', parseMon(b), t));
      }
      if (ex) {
        (ex.wild || []).forEach(w => add('wild', '野外・' + ex.zh, fromExtra(w), t));
        Object.entries(ex.lure || {}).forEach(([k, l]) => l.forEach(w => add('wild', k + '・' + ex.zh, fromExtra(w), t)));
        Object.entries(ex.task || {}).forEach(([k, l]) => l.forEach(w => add('wild', k + '・' + ex.zh, fromExtra(w), t)));
        Object.entries(ex.egg || {}).forEach(([k, l]) => l.forEach(w => add('wild', k + '・' + ex.zh, fromExtra(w), t)));
      } else if (/^(event|pokemon-go-tour)$/.test(e.eventType) && x.generic && x.generic.hasSpawns) unknown.push(e);
    });

    const TIER_ZH = { '1-Star Raids': '一星', '3-Star Raids': '三星', '5-Star Raids': '五星', 'Mega Raids': '超級' };
    // 沒有日期的頭目只在資料夠新時才可信（離線看舊快取時略過）
    (now - stamp < 2 * DAY ? D.raids : []).forEach(b => {
      const mon = parseMon(b);
      if (!mon || timedRaids.has(mon.dex + mon.form + mon.shadow)) return; // 已由活動時程列出（含日期）
      add('raid', (mon.shadow ? '暗影' : '') + (TIER_ZH[b.tier] || '') + '團戰', mon);
    });
    D.rocketLineups.forEach(g => {
      const leader = { Giovanni: '老大 阪木', Cliff: '幹部 克里夫', Arlo: '幹部 亞洛', Sierra: '幹部 希爾拉' }[g.name];
      const gl = GRUNT_LINES[g.type];
      if (/Decoy/.test(g.name)) return;
      const label = leader || `${gl ? gl[0] + '系' : '多屬性'}手下（${/Female/.test(g.name) ? '女' : '男'}）`;
      const note = leader ? '' : gl ? `「${gl[1]}」` : '「只有贏家才能贏」等通用台詞';
      ['firstPokemon', 'secondPokemon', 'thirdPokemon'].forEach(k => (g[k] || []).filter(p => p.isEncounter).forEach(p => {
        const mon = parseMon(p);
        if (mon) { mon.shadow = true; add('rocket', label, mon, { note }); }
      }));
    });
    D.research.forEach(t => (t.rewards || []).forEach(p => { if (/pm\d|pokemon_icon|poke_capture/.test(p.image || '')) add('task', '田野調查', parseMon(p), { note: taskZh(t.text) }); }));
    D.eggs.forEach(p => add('task', `${parseInt(p.eggType)} 公里蛋${p.isAdventureSync ? '（每週步行獎勵）' : p.isGiftExchange ? '（路線禮物）' : ''}`, parseMon(p), { note: p.rarity >= 4 ? '稀有' : '' }));
    return { sources: out, unknown, skip };
  }

  // 同一種寶可夢（同一進化鏈起點）合併成一張卡
  function group(sources) {
    const by = new Map();
    sources.forEach(s => {
      const fam = line(s.mon.dex).pop();
      const key = [s.kind === 'max' ? 'max' + s.targets.map(t => t.name) : '', fam, s.mon.form || '', !!s.mon.shadow].join('|');
      let c = by.get(key);
      if (!c) by.set(key, c = { mon: s.mon, max: s.kind === 'max', sources: [], targets: [] });
      if (line(c.mon.dex).includes(s.mon.dex)) c.mon = s.mon; // 顯示最初的型態
      if (!c.sources.some(o => o.label === s.label && o.note === s.note && o.start === s.start)) c.sources.push(s);
      s.targets.forEach(t => { if (!c.targets.includes(t)) c.targets.push(t); });
    });
    return [...by.values()].map(c => {
      c.targets.sort((a, b) => a.tier - b.tier || b.score - a.score);
      c.sources.sort((a, b) => (a.start || 0) - (b.start || 0) || (a.end || Infinity) - (b.end || Infinity));
      c.tier = c.targets[0].tier; c.score = c.targets[0].score;
      c.start = Math.min(...c.sources.map(s => s.start || 0));
      c.end = Math.min(...c.sources.map(s => s.end || Infinity));
      c.done = !c.max && c.targets.every(t => owned.has(t.p.name));
      return c;
    });
  }

  /* ---------- 畫面 ---------- */
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function fmt(t, time) {
    const d = new Date(t), p = n => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()}` + (time ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : '');
  }
  function when(s, now) {
    if (!s.start) return '';
    const short = s.end - s.start < DAY; // 幾小時的活動要標出時刻
    const range = short ? `${fmt(s.start, true)}–${fmt(s.end, true).split(' ')[1]}` : `${fmt(s.start)}–${fmt(s.end, true)}`;
    if (s.start > now) {
      const days = Math.round((new Date(s.start).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY);
      return `<b class="text-sky-300">${range}</b> <span class="text-slate-400">${days <= 0 ? '今天' : days === 1 ? '明天' : days + ' 天後'}</span>`;
    }
    const h = (s.end - now) / 3600000;
    const left = h < 24 ? `剩 ${Math.max(1, Math.floor(h))} 小時` : `剩 ${Math.floor(h / 24)} 天`;
    return `<b class="${h < 48 ? 'text-rose-300' : 'text-emerald-300'}">到 ${fmt(s.end, true)}</b> <span class="${h < 48 ? 'text-rose-300' : 'text-slate-400'}">${left}</span>`;
  }
  const monName = m => (m.shadow ? '暗影' : '') + (m.form ? FORM_ZH[m.form] : '') + (EVO_DATA.names[m.dex] || SP[m.dex].zh);
  function monSprite(c) {
    const m = c.mon;
    if (!m.form) return m.dex;
    const same = c.targets.find(t => t.p && t.p.dexId === m.dex && !isMega(t.p));
    return FORM_SPRITE[m.dex + m.form] || (same ? same.p.spriteId : m.dex);
  }
  const KIND = {
    raid: { icon: '⚔️', cls: 'text-rose-300' }, wild: { icon: '🌿', cls: 'text-emerald-300' }, rocket: { icon: '🚀', cls: 'text-purple-300' },
    max: { icon: '🌀', cls: 'text-sky-300' }, task: { icon: '📋', cls: 'text-slate-300' }
  };
  const img = (id, dex, name, size) => `<img src="${getArtworkUrl(id)}" alt="${esc(name)}" loading="lazy" onerror="handleImgError(this, ${dex})" class="${size} shrink-0 object-contain" />`;

  let modalRefs = [];
  window.nowOpen = i => { const u = modalRefs[i]; if (u) openPokemonModal(u.r.id, u.idx, u.idx === 300 ? u.p : undefined); };

  function readiness(u) {
    const tags = [];
    if (isMega(u.p)) tags.push('要超級能量');
    if (/\*/.test(u.p.fast + u.p.charged)) tags.push('要限定招式');
    return tags.length ? `<span class="text-amber-300">${tags.join('・')}</span>` : '<span class="text-emerald-300">練了就能用</span>';
  }
  function targetHTML(t) {
    if (t.max) return `<a href="max.html" class="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-1.5 hover:border-slate-500">
        ${img(t.dex, t.dex, t.name, 'h-11 w-11')}
        <span class="min-w-0 flex-1"><span class="block text-[13px] font-bold text-white">${esc(t.name)}</span>
        <span class="block text-[11px] text-slate-400">${t.uses.slice(0, 3).map(u => u.text).join('、')}</span></span></a>`;
    const u = t.uses[0], i = modalRefs.push(u) - 1;
    const more = t.uses.length > 3 ? ` 等 ${t.uses.length} 項` : '';
    return `<div class="flex items-center gap-2 rounded-lg border ${owned.has(t.p.name) ? 'border-emerald-500/60' : 'border-slate-800'} bg-slate-900/70 p-1.5">
      <button type="button" onclick="nowOpen(${i})" class="flex min-w-0 flex-1 items-center gap-2 text-left" title="看配招與進化">
        ${img(t.p.spriteId, t.p.dexId, t.p.name, 'h-11 w-11')}
        <span class="min-w-0 flex-1"><span class="block text-[13px] font-bold leading-tight text-white">${esc(t.p.name)}</span>
        <span class="block text-[11px] leading-tight text-slate-400">${t.uses.slice(0, 3).map(x => x.text).join('、')}${more}</span>
        <span class="block text-[11px] leading-tight">${readiness(u)}</span></span>
      </button>${ownToggleHTML(t.p.name)}</div>`;
  }
  function cardHTML(c, now) {
    const T = TIERS[c.tier], src = c.sources.slice(0, 4), rest = c.sources.length - src.length;
    const shown = c.targets.slice(0, 3), restT = c.targets.length - shown.length;
    return `<article class="now-card flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-[#0f1623] p-3 ${c.done ? 'opacity-60' : ''}">
      <div class="flex items-start gap-3">
        <div class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border ${c.mon.shadow ? 'border-purple-500/50 bg-purple-500/10' : 'border-slate-700 bg-slate-900'}">${img(monSprite(c), c.mon.dex, monName(c.mon), 'h-14 w-14')}</div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 class="text-base font-black text-white">${esc(monName(c.mon))}</h3>
            <span class="rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${T.cls}">${T.label}</span>
            ${c.done ? '<span class="text-[11px] font-bold text-emerald-300">✅ 已齊</span>' : ''}
          </div>
          <ul class="mt-1 space-y-1 text-xs leading-snug">${src.map(s => `<li><span class="font-bold ${KIND[s.kind].cls}">${KIND[s.kind].icon} ${esc(s.label)}</span> ${when(s, now)}${s.note ? `<span class="block text-slate-400">${esc(s.note)}</span>` : ''}</li>`).join('')}${rest > 0 ? `<li class="text-slate-500">另有 ${rest} 種取得方式</li>` : ''}</ul>
        </div>
      </div>
      <div class="space-y-1.5"><div class="text-[11px] font-bold text-slate-400">練成</div>${shown.map(targetHTML).join('')}${restT > 0 ? `<div class="text-[11px] text-slate-500">另外還能練成：${c.targets.slice(3).map(t => esc(t.p ? t.p.name : t.name)).join('、')}</div>` : ''}</div>
    </article>`;
  }

  const FILTERS = [['all', '全部'], ['raid', '⚔️ 團戰'], ['wild', '🌿 野外・活動'], ['rocket', '🚀 火箭隊'], ['max', '🌀 極巨'], ['task', '📋 調查・蛋']];
  const FOLD = 6; // 「全部」時每區先顯示幾張
  const expanded = new Set();
  let filter = 'all', hideDone = false, mainOnly = false, taskOpen = false;
  let data = null, stamp = 0, error = '', loading = false;

  const btn = (on, attrs, label) => `<button type="button" ${attrs} aria-pressed="${on}" class="shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs ${on ? 'border-sky-400 bg-sky-500 font-extrabold text-slate-950' : 'border-slate-700/80 bg-slate-900/90 font-medium text-slate-300 hover:text-white'}">${label}</button>`;
  const byWorth = (a, b) => a.done - b.done || a.tier - b.tier || b.score - a.score;
  function section(id, title, sub, cards, now) {
    if (!cards.length) return '';
    const fold = filter === 'all' && cards.length > FOLD && !expanded.has(id), show = fold ? cards.slice(0, FOLD) : cards;
    return `<section class="mb-8" id="now-${id}"><div class="mb-3 flex flex-wrap items-baseline gap-x-3"><h2 class="text-lg font-black text-white">${title}</h2><span class="text-xs text-slate-400">${sub}</span></div>
      <div class="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3">${show.map(c => cardHTML(c, now)).join('')}</div>
      ${filter === 'all' && cards.length > FOLD ? `<div class="mt-3 text-center">${btn(false, `data-nx="${id}"`, fold ? `顯示全部 ${cards.length} 種` : '收合')}</div>` : ''}</section>`;
  }

  window.renderNow = function () {
    const box = document.getElementById('nowView');
    if (!box || !document.body.classList.contains('view-now')) return;
    const now = Date.now();
    modalRefs = [];
    const bar = `<div class="no-scrollbar mb-5 flex gap-2 overflow-x-auto" id="nowFilters">${FILTERS.map(([k, l]) => btn(filter === k, `data-nf="${k}"`, l)).join('')}
      <span class="mx-1 w-px shrink-0 bg-slate-700"></span>${btn(mainOnly, 'data-nt="main"', '只看主力')}${btn(hideDone, 'data-nt="done"', '隱藏已有')}</div>`;
    if (!data) {
      box.innerHTML = bar + `<div class="rounded-2xl border border-slate-800 bg-slate-900/60 py-14 text-center text-sm text-slate-300">${error ? `讀不到最新資料，請確認網路後再試。<div class="mt-3">${btn(false, 'data-nt="reload"', '重新整理')}</div>` : '讀取最新的團戰與活動資料…'}</div>`;
      return;
    }
    const { sources, unknown, skip } = buildSources(data, now);
    const keep = c => (!mainOnly || c.tier === 0) && (!hideDone || !c.done);
    const pick = (fn, sort) => group(sources.filter(s => fn(s) && (filter === 'all' || s.kind === filter))).filter(keep).sort(sort || byWorth);
    const limited = s => s.kind !== 'rocket' && s.kind !== 'task';
    const cur = pick(s => limited(s) && (!s.start || s.start <= now));
    const next = pick(s => limited(s) && s.start > now, (a, b) => a.done - b.done || a.start - b.start || byWorth(a, b));
    const rocket = pick(s => s.kind === 'rocket');
    const task = pick(s => s.kind === 'task');

    // 最優先：還沒有的陣容主力，兩週內抓得到
    const top = group(sources.filter(s => s.kind !== 'task' && s.kind !== 'max' && (!s.start || s.start < now + 14 * DAY))).filter(c => !c.done && c.tier === 0)
      .map(c => { const t = c.targets.find(x => !owned.has(x.p.name)); return { c, t }; }).filter(x => x.t.tier === 0).sort((a, b) => b.t.score - a.t.score).slice(0, 6);
    const topHTML = filter !== 'all' || !top.length ? '' : `<section class="mb-8 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
      <h2 class="text-base font-black text-amber-300">🎯 兩週內最值得抓</h2><p class="mb-3 text-xs text-slate-300">你還沒有的陣容主力，隊長優先。</p>
      <ol class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">${top.map(({ c, t }, n) => {
        const s = c.sources[0], i = modalRefs.push(t.uses[0]) - 1;
        return `<li><button type="button" onclick="nowOpen(${i})" class="flex h-full w-full items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 p-2 text-left hover:border-amber-400/60">
          <span class="w-5 shrink-0 text-center text-sm font-black text-amber-300">${n + 1}</span>${img(monSprite(c), c.mon.dex, monName(c.mon), 'h-12 w-12')}
          <span class="min-w-0 flex-1 text-xs leading-snug"><b class="text-sm text-white">${esc(monName(c.mon))}</b>${t.p.name !== monName(c.mon) ? `<span class="text-slate-400"> → ${esc(t.p.name)}</span>` : ''}
          <span class="block text-slate-300">${t.uses[0].text}</span><span class="block ${KIND[s.kind].cls}">${KIND[s.kind].icon} ${esc(s.label)} ${when(s, now)}</span></span></button></li>`;
      }).join('')}</ol></section>`;

    const miss = (filter === 'all' || filter === 'wild') && unknown.length ? `<p class="mb-8 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-300">以下活動有野外加量，但名單還沒收錄：${unknown.map(e => `<a class="text-sky-300 underline" target="_blank" rel="noopener" href="${esc(e.link)}">${esc(e.name)}（${fmt(e.s)}–${fmt(e.e)}）</a>`).join('、')}</p>` : '';
    const taskHTML = !task.length ? '' : `<details class="mb-8 rounded-2xl border border-slate-800 bg-slate-900/40 p-4" ${taskOpen || filter === 'task' ? 'open' : ''} id="nowTask"><summary class="cursor-pointer text-lg font-black text-white">📋 平時也能拿：田野調查・蛋 <span class="text-xs font-normal text-slate-400">${task.length} 種，看機率</span></summary>
      <div class="mt-3 grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3">${task.map(c => cardHTML(c, now)).join('')}</div></details>`;
    const skipHTML = (filter === 'all' || filter === 'raid') && skip.length ? `<p class="-mt-5 mb-8 text-xs text-slate-400">目前也在團戰、但不在主力與打手榜內：${skip.map(esc).join('、')}</p>` : '';
    const body = section('cur', '⏰ 現在可抓', '限時的團戰與活動，用途最大的排前面', cur, now) + skipHTML
      + section('rocket', '🚀 火箭隊暗影', '目前的陣容，看台詞找手下', rocket, now)
      + section('next', '📅 接下來', '45 天內，依日期排序', next, now) + miss + taskHTML;
    box.innerHTML = bar + topHTML + (body || '<div class="rounded-2xl border border-slate-800 bg-slate-900/60 py-14 text-center text-sm text-slate-300">這個條件下沒有要抓的</div>')
      + `<footer class="border-t border-slate-800 pt-4 text-xs leading-relaxed text-slate-400">
        <p>${error ? '⚠ 目前連不上資料來源，顯示的是上次的資料。' : ''}資料更新：${new Date(stamp).toLocaleString('zh-TW', { hour12: false })} <button type="button" data-nt="reload" class="ml-1 text-sky-300 underline">重新整理</button></p>
        <p>團戰、火箭隊、調查、蛋與時程：<a class="text-sky-300 underline" href="https://leekduck.com/" target="_blank" rel="noopener">Leek Duck</a>（經 <a class="text-sky-300 underline" href="https://github.com/bigfoott/ScrapedDuck" target="_blank" rel="noopener">ScrapedDuck</a>），自動更新。活動野外名單為手動整理。</p>
        <p>只列對陣容或打手榜有用的寶可夢。強力打手＝該系前 ${POOL_RANK} 名或「值得培養」；平民先用＝不靠神獸、超級進化與限定招式。</p></footer>`;
  };

  document.getElementById('nowView').addEventListener('click', e => {
    const b = e.target.closest('[data-nf],[data-nt],[data-nx]');
    if (!b) return;
    if (b.dataset.nx) expanded.has(b.dataset.nx) ? expanded.delete(b.dataset.nx) : expanded.add(b.dataset.nx);
    else if (b.dataset.nf) filter = b.dataset.nf;
    else if (b.dataset.nt === 'main') mainOnly = !mainOnly;
    else if (b.dataset.nt === 'done') hideDone = !hideDone;
    else { load(true); return; }
    const x = document.getElementById('nowFilters').scrollLeft;
    renderNow();
    document.getElementById('nowFilters').scrollLeft = x;
  });
  document.getElementById('nowView').addEventListener('toggle', e => { if (e.target.id === 'nowTask') taskOpen = e.target.open; }, true);

  async function load(force) {
    if (loading) return;
    if (!data) try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c) { data = c.data; stamp = c.t; } } catch (_) {}
    renderNow();
    if (data && !force && Date.now() - stamp < TTL) return;
    loading = true;
    try {
      const parts = await Promise.all(FILES.map(async f => {
        const r = await fetch(`${BASE}${f}.min.json`, { cache: 'no-cache' });
        if (!r.ok) throw new Error(f + ' ' + r.status);
        const j = await r.json();
        if (!Array.isArray(j)) throw new Error(f);
        return [f, j];
      }));
      data = Object.fromEntries(parts); stamp = Date.now(); error = '';
      try { localStorage.setItem(CACHE, JSON.stringify({ t: stamp, data })); } catch (_) {}
    } catch (e) { error = String(e.message || e); }
    loading = false;
    renderNow();
  }

  /* ---------- 分頁切換（#now / #dex） ---------- */
  function setView() {
    const v = location.hash === '#dex' ? 'dex' : 'now';
    document.body.classList.toggle('view-now', v === 'now');
    document.body.classList.toggle('view-dex', v === 'dex');
    document.querySelectorAll('[data-view]').forEach(a => a.dataset.view === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    if (v === 'now') load();
  }
  window.addEventListener('hashchange', () => { setView(); window.scrollTo(0, 0); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && document.body.classList.contains('view-now')) load(); });
  setView();
  window.nowNames = [...TARGETS.keys()]; // 供「已擁有」統計
  updateOwnedStats();
})();
