/* ==========================================================================
   祝问问生日快乐 · 千禧年博客 —— 交互逻辑
   桌面 / 窗口 / 开屏 / 留言簿 / 相片簿 / 音乐盒 / 特效
   ========================================================================== */
(function () {
'use strict';

/* ---------------------------------------------------------------- 工具 */
const $  = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
const rnd = (a, b) => a + Math.random() * (b - a);
const rndi = (a, b) => Math.floor(rnd(a, b + 1));
const pick = arr => arr[rndi(0, arr.length - 1)];
const pad2 = n => (n < 10 ? '0' : '') + n;
const fmtTime = s => Math.floor(s / 60) + ':' + pad2(Math.floor(s % 60));
const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const NOTE_NAMES = { C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,'F#':5,Gb:5,G:6,'G#':7,Ab:7,A:8,'A#':9,Bb:9,B:11 };
function freqOf(n) {
  const m = /^([A-G][#b]?)(-?\d)$/.exec(n); if (!m) return 0;
  let semi = NOTE_NAMES[m[1]] + (parseInt(m[2], 10) + 1) * 12;   // MIDI
  return 440 * Math.pow(2, (semi - 69) / 12);
}

/* ---------------------------------------------------------------- 轻提示 */
function toast(msg) {
  let t = document.querySelector('.bw-toast');
  if (!t) { t = document.createElement('div'); t.className = 'bw-toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------------------------------------------------------------- 存储层 */
/* 图片：优先 IndexedDB；file:// 协议下浏览器禁用 IndexedDB，自动降级到 localStorage */
const IS_FILE = location.protocol === 'file:';
const PhotoStore = {
  db: null,
  mode: IS_FILE ? 'ls' : 'idb',     // idb | ls
  mem: {},
  async open() {
    if (this.mode === 'ls') return null;
    if (this.db) return this.db;
    return new Promise((res, rej) => {
      let req;
      try { req = indexedDB.open('wenwen_birthday', 1); }
      catch (e) { this.mode = 'ls'; return res(null); }
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      };
      req.onsuccess = e => { this.db = e.target.result; res(this.db); };
      req.onerror = () => { this.mode = 'ls'; res(null); };
      req.onblocked = () => { this.mode = 'ls'; res(null); };
    });
  },
  lsAll() { return LS.get('wenwen_photos_v1', []) || []; },
  lsWrite(list) {
    try { return LS.set('wenwen_photos_v1', list); }
    catch (e) { return false; }
  },
  async put(rec) {
    const db = await this.open();
    if (!db) {
      const list = this.lsAll().filter(p => p.id !== rec.id);
      list.push(rec);
      if (!this.lsWrite(list)) throw new Error('本机存储空间不足，请删除一些照片');
      return rec;
    }
    return new Promise((res, rej) => {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').put(rec);
      tx.oncomplete = () => res(rec);
      tx.onerror = () => rej(tx.error);
    });
  },
  async all() {
    const db = await this.open();
    if (!db) return this.lsAll();
    return new Promise((res, rej) => {
      const tx = db.transaction('photos', 'readonly');
      const rq = tx.objectStore('photos').getAll();
      rq.onsuccess = () => res(rq.result || []);
      rq.onerror = () => rej(rq.error);
    });
  },
  async del(id) {
    const db = await this.open();
    if (!db) { this.lsWrite(this.lsAll().filter(p => p.id !== id)); return; }
    return new Promise(res => {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').delete(id);
      tx.oncomplete = res; tx.onerror = res;
    });
  }
};
let PHOTOS = {};                                   // id -> {id,data,ts,kind}
async function refreshPhotos() {
  try { const list = await PhotoStore.all(); PHOTOS = {}; list.forEach(p => PHOTOS[p.id] = p); }
  catch (e) { PHOTOS = {}; }
}

const K_MSG = 'wenwen_gb_v1', K_ALBUM = 'wenwen_album_v1', K_CNT = 'wenwen_cnt_v1';

/* ---------------------------------------------------------------- 音效引擎 */
const Sound = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  blip(freq, dur, type, vol) {
    const ctx = this.ensure(); if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(vol || 0.06, ctx.currentTime + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (dur || 0.12));
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + (dur || 0.12) + 0.02);
  },
  click() { this.blip(880, 0.06, 'square', 0.045); },
  pop()   { this.blip(660, 0.09, 'triangle', 0.07); setTimeout(() => this.blip(990, 0.12, 'triangle', 0.06), 70); }
};

/* ---------------------------------------------------------------- 曲库 */
const TRACKS = [
  { name:'生日快乐', bpm:100, notes:[
    ['G3',.5],['G3',.5],['A4',1],['G4',1],['C5',1],['B4',2],
    ['G3',.5],['G3',.5],['A4',1],['G4',1],['D5',1],['C5',2],
    ['G3',.5],['G3',.5],['G5',1],['E5',1],['C5',1],['B4',1],['A4',2],
    ['F5',.5],['F5',.5],['E5',1],['C5',1],['D5',1],['C5',2] ]},
  { name:'两只老虎', bpm:116, notes:[
    ['C4',1],['D4',1],['E4',1],['C4',1],['C4',1],['D4',1],['E4',1],['C4',1],
    ['E4',1],['F4',1],['G4',2],['E4',1],['F4',1],['G4',2],
    ['G4',1],['A4',1],['G4',1],['F4',1],['E4',1],['C4',2],
    ['G4',1],['A4',1],['G4',1],['F4',1],['E4',1],['C4',2],
    ['C4',1],['G3',1],['C4',2],['C4',1],['G3',1],['C4',2] ]},
  { name:'小星星', bpm:124, notes:[
    ['C4',1],['C4',1],['G4',1],['G4',1],['A4',1],['A4',1],['G4',2],
    ['F4',1],['F4',1],['E4',1],['E4',1],['D4',1],['D4',1],['C4',2],
    ['G4',1],['G4',1],['F4',1],['F4',1],['E4',1],['E4',1],['D4',2],
    ['C4',1],['C4',1],['G4',1],['G4',1],['A4',1],['A4',1],['G4',2],
    ['F4',1],['F4',1],['E4',1],['E4',1],['D4',1],['D4',1],['C4',2] ]},
  { name:'欢乐颂', bpm:104, notes:[
    ['E4',1],['E4',1],['F4',1],['G4',1],['G4',1],['F4',1],['E4',1],['D4',1],
    ['C4',1],['C4',1],['D4',1],['E4',1],['E4',1.5],['D4',.5],['D4',2],
    ['E4',1],['E4',1],['F4',1],['G4',1],['G4',1],['F4',1],['E4',1],['D4',1],
    ['C4',1],['C4',1],['D4',1],['E4',1],['D4',1.5],['C4',.5],['C4',2] ]},
  { name:'新年好', bpm:112, notes:[
    ['G4',1],['G4',1],['A4',1],['G4',1],['C5',2],
    ['G4',1],['G4',1],['A4',1],['G4',1],['D5',2],
    ['G4',1],['G4',1],['C5',1],['A4',1],['G4',1],['E4',1],['D4',2],
    ['F4',1],['F4',1],['E4',1],['C4',1],['D4',1],['E4',1],['C4',2] ]}
];
TRACKS.forEach(t => {
  const beats = t.notes.reduce((s, n) => s + n[1], 0);
  t.dur = beats * 60 / t.bpm;
});

const Player = {
  ctx: null, cur: 0, playing: false, t0: 0, dur: 0, timer: null, raf: null,
  nodes: [], progress: 0, elapsed: 0,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  note(freq, dur, when, type, vol) {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol || 0.16, when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur * 0.95);
    o.connect(g); g.connect(ctx.destination);
    o.start(when); o.stop(when + dur);
    this.nodes.push(o);
    if (type !== 'triangle') {                     // 加一层柔和泛音
      const o2 = ctx.createOscillator(), g2 = ctx.createGain();
      o2.type = 'sine'; o2.frequency.value = freq * 2;
      g2.gain.setValueAtTime(0.0001, when);
      g2.gain.linearRampToValueAtTime((vol || 0.16) * 0.35, when + 0.03);
      g2.gain.exponentialRampToValueAtTime(0.0001, when + dur * 0.8);
      o2.connect(g2); g2.connect(ctx.destination);
      o2.start(when); o2.stop(when + dur);
      this.nodes.push(o2);
    }
  },
  play(idx) {
    this.stop(true);
    const ctx = this.ensure(); if (!ctx) return;
    if (idx !== undefined && idx !== this.cur) this.cur = idx;
    const tr = TRACKS[this.cur];
    const beat = 60 / tr.bpm;
    let t = ctx.currentTime + 0.12;
    const start = t;
    tr.notes.forEach(n => {
      const f = freqOf(n[0]);
      if (f) this.note(f, n[1] * beat * 0.92, t, 'triangle', 0.15);
      t += n[1] * beat;
    });
    this.dur = t - start; this.t0 = start; this.playing = true;
    this.timer = setTimeout(() => this.next(true), (this.dur + 0.25) * 1000);
    this.loop(); this.syncUI();
  },
  next(auto) {
    if (auto) { this.cur = (this.cur + 1) % TRACKS.length; this.syncUI(); }
    this.play();
  },
  prev() { this.cur = (this.cur - 1 + TRACKS.length) % TRACKS.length; this.play(); },
  stop(silent) {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
    this.nodes.forEach(n => { try { n.stop(); } catch (e) {} });
    this.nodes = [];
    this.playing = false; this.progress = 0; this.elapsed = 0;
    if (!silent) this.syncUI();
  },
  toggle() { if (this.playing) { this.stop(); } else { this.play(); } },
  loop() {
    const step = () => {
      if (!this.playing || !this.ctx) return;
      const el = Math.max(0, this.ctx.currentTime - this.t0);
      this.progress = Math.min(1, el / this.dur);
      this.elapsed = el;
      this.syncUI();
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  },
  syncUI() {
    const tr = TRACKS[this.cur];
    const pct = this.playing ? (this.progress || 0) * 100 : 0;
    const now = this.playing ? (this.elapsed || 0) : 0;
    ['mp3Fill', 'mwFill'].forEach(id => { const e = document.getElementById(id); if (e) e.style.width = pct + '%'; });
    ['mp3Now', 'mwNow'].forEach(id => { const e = document.getElementById(id); if (e) e.textContent = fmtTime(now); });
    ['mp3All', 'mwAll'].forEach(id => { const e = document.getElementById(id); if (e) e.textContent = fmtTime(tr.dur); });
    ['mp3Title', 'mwTitle'].forEach(id => { const e = document.getElementById(id); if (e) e.textContent = tr.name; });
    $$('[data-mp="play"]').forEach(b => { b.textContent = this.playing ? '❚❚' : '▶'; });
    $$('.playlist li, .mw-list li').forEach(li => {
      const i = parseInt(li.dataset.i, 10);
      li.classList.toggle('on', i === this.cur);
    });
  }
};

/* ---------------------------------------------------------------- 窗口管理 */
const WM = {
  wins: {}, zTop: 100,
  create(opts) {
    const wrap = document.createElement('div');
    wrap.className = 'win';
    wrap.style.width = opts.width + 'px';
    wrap.style.height = opts.height + 'px';
    wrap.style.left = (opts.x !== undefined ? opts.x : 60) + 'px';
    wrap.style.top = (opts.y !== undefined ? opts.y : 40) + 'px';
    wrap.innerHTML =
      '<div class="win-title">' + (opts.icon || '') +
      '<b>' + (opts.title || '') + '</b>' +
      '<span class="win-btns">' +
        '<i class="b-min" data-act="min" title="最小化"></i>' +
        '<i class="b-max" data-act="max" title="最大化"></i>' +
        '<i class="b-close" data-act="close" title="关闭"></i>' +
      '</span></div>' +
      '<div class="win-body"></div>';
    document.getElementById('winLayer').appendChild(wrap);

    const rec = {
      el: wrap,
      body: $('.win-body', wrap),
      title: $('.win-title b', wrap),
      taskBtn: null,
      state: { x: 0, y: 0, w: 0, h: 0 },
      min: false
    };
    this.wins[opts.id] = rec;

    /* 任务栏按钮 */
    const tb = document.createElement('div');
    tb.className = 'task-btn';
    tb.innerHTML = (opts.taskIcon || '') + '<span>' + (opts.taskTitle || opts.title || '') + '</span>';
    tb.addEventListener('click', () => {
      if (rec.min) { rec.min = false; wrap.classList.remove('min'); }
      else if (document.activeElement && wrap.contains(document.activeElement)) { rec.min = true; wrap.classList.add('min'); }
      else { wrap.classList.add('min'); rec.min = true; }
      this.focus(opts.id);
    });
    document.getElementById('tasklist').appendChild(tb);
    rec.taskBtn = tb;

    /* 按钮行为 */
    $('.win-btns', wrap).addEventListener('click', e => {
      const act = e.target.dataset.act; if (!act) return;
      Sound.click();
      if (act === 'close') this.close(opts.id);
      if (act === 'min') { rec.min = true; wrap.classList.add('min'); }
      if (act === 'max') {
        if (wrap.classList.contains('max')) {
          wrap.classList.remove('max');
          wrap.style.left = rec.state.x + 'px'; wrap.style.top = rec.state.y + 'px';
          wrap.style.width = rec.state.w + 'px'; wrap.style.height = rec.state.h + 'px';
        } else {
          rec.state = {
            x: parseInt(wrap.style.left, 10) || 0, y: parseInt(wrap.style.top, 10) || 0,
            w: wrap.offsetWidth, h: wrap.offsetHeight
          };
          wrap.classList.add('max');
          wrap.style.left = '0px'; wrap.style.top = '0px';
          wrap.style.width = '100%'; wrap.style.height = '100%';
        }
      }
    });

    /* 拖动 */
    const bar = $('.win-title', wrap);
    bar.addEventListener('pointerdown', e => {
      if (e.target.dataset.act || wrap.classList.contains('max')) return;
      const sx = e.clientX, sy = e.clientY;
      const ox = wrap.offsetLeft, oy = wrap.offsetTop;
      const move = ev => {
        wrap.style.left = Math.max(-wrap.offsetWidth + 120, ox + ev.clientX - sx) + 'px';
        wrap.style.top = Math.max(0, oy + ev.clientY - sy) + 'px';
      };
      const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
    });

    this.focus(opts.id);
    if (opts.build) opts.build(rec.body);
    return rec;
  },
  focus(id) {
    const r = this.wins[id]; if (!r) return;
    r.el.style.zIndex = ++this.zTop;
    $$('.task-btn').forEach(b => b.classList.remove('active'));
    if (r.taskBtn) r.taskBtn.classList.add('active');
  },
  close(id) {
    const r = this.wins[id]; if (!r) return;
    r.el.remove(); if (r.taskBtn) r.taskBtn.remove();
    delete this.wins[id];
  }
};

/* ---------------------------------------------------------------- 模态框 */
function modal(title, html) {
  const layer = document.getElementById('modalLayer');
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = '<div class="m-title">' + title + '</div><div class="m-body">' + html + '</div>' +
                '<div class="m-foot"><button class="btn-ok" type="button">确定</button></div>';
  m.style.left = Math.round((window.innerWidth - 330) / 2) + 'px';
  m.style.top = Math.round((window.innerHeight - 180) / 2) + 'px';
  layer.appendChild(m);
  $('.btn-ok', m).addEventListener('click', () => { Sound.click(); m.remove(); });
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  return m;
}

/* ---------------------------------------------------------------- 桌面交互 */
function initDesktop() {
  const icons = $$('.dicon');
  icons.forEach(ic => {
    ic.addEventListener('click', () => {
      icons.forEach(o => o.classList.remove('sel')); ic.classList.add('sel');
    });
    ic.addEventListener('dblclick', () => { Sound.pop(); openApp(ic.dataset.app); });
    ic.addEventListener('keydown', e => { if (e.key === 'Enter') openApp(ic.dataset.app); });
  });

  const startBtn = document.getElementById('startBtn');
  const menu = document.getElementById('startMenu');
  startBtn.addEventListener('click', e => {
    e.stopPropagation(); Sound.click();
    menu.hidden = !menu.hidden;
  });
  document.addEventListener('click', () => { menu.hidden = true; });
  menu.addEventListener('click', e => {
    const li = e.target.closest('li'); if (!li) return;
    Sound.pop();
    menu.hidden = true;
    if (li.dataset.app) openApp(li.dataset.app);
    else if (li.dataset.act === 'about') {
      modal('关于本站', '<div class="big">🏮</div>' +
        '<div style="text-align:center;line-height:2">祝问问生日快乐<br>' +
        '<span style="color:#8e1b16">手写 HTML · 千禧年复刻版</span><br>' +
        '留言与照片保存在本机浏览器<br>Best viewed in 800×600</div>');
    }
  });

  const clock = document.getElementById('trayClock');
  const tick = () => {
    const d = new Date();
    clock.textContent = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  };
  tick(); setInterval(tick, 1000);
}

/* ---------------------------------------------------------------- 应用入口 */
function openApp(app) {
  if (app === 'blog') return openBlog();
  if (app === 'music') return openMusic();
  if (app === 'guest') return openBlog('#post-guest');
  if (app === 'cake') return openBlog('#post-hello');
  if (app === 'pc') {
    return modal('我的电脑', '<div class="big">🖥️</div>' +
      '<div style="text-align:center;line-height:2">内存：640 MB（千禧年限定款）<br>' +
      '硬盘：4.7 GB　显卡：2 MB<br>' +
      '已连接设备：生日博客 · 音乐盒 · 留言簿</div>');
  }
  if (app === 'trash') {
    return modal('回收站', '<div class="big">🗑️</div>' +
      '<div style="text-align:center;line-height:2">回收站是空的。<br>就像问问的青春一样，一去不返。</div>');
  }
}

/* ---------------------------------------------------------------- 博客窗口 */
let blogReady = false;
function openBlog(scrollTo) {
  if (WM.wins.blog) {
    WM.focus('blog');
    if (scrollTo) setTimeout(() => scrollToPost(scrollTo), 60);
    return;
  }
  const w = window.innerWidth, h = window.innerHeight;
  const width = Math.min(1080, w - 40), height = Math.min(720, h - 90);
  const rec = WM.create({
    id: 'blog', title: '祝问问生日快乐 — 问问的博客', width: width, height: height,
    x: Math.max(20, Math.round((w - width) / 2)), y: Math.max(16, Math.round((h - height) / 2 - 10)),
    icon: '<svg viewBox="0 0 48 48"><use href="#i-blog"/></svg>',
    taskIcon: '<svg viewBox="0 0 48 48"><use href="#i-blog"/></svg>',
    taskTitle: '问问的博客',
    build: body => { body.appendChild(spl.content.cloneNode(true)); startSplash(body); }
  });
  rec.pendingScroll = scrollTo || null;
}

function startSplash(body) {
  const sp = $('.splash', body);
  const fill = $('#spFill', sp), txt = $('#spText', sp), pct = $('#spPct', sp), btn = $('#spEnter', sp);
  const fast = /[?&]fast=1/.test(location.search);
  const stages = [
    [0,  '正在加载美好回忆…'], [18, '正在铺红地毯…'], [38, '正在挂灯笼…'],
    [58, '正在烤蛋糕…'], [76, '正在翻留言簿…'], [92, '正在放鞭炮…']
  ];
  let p = 0, si = 0;
  const timer = setInterval(() => {
    p += fast ? rndi(12, 25) : rndi(3, 8);
    if (p > 100) p = 100;
    fill.style.width = p + '%'; pct.textContent = p + '%';
    while (si < stages.length && p >= stages[si][0]) { txt.textContent = stages[si][1]; si++; }
    if (p >= 100) {
      clearInterval(timer);
      txt.textContent = '加载完成！欢迎光临～';
      btn.disabled = false;
      Sound.pop();
      if (fast) setTimeout(enter, 120);
    }
  }, fast ? 40 : 130);

  const enter = () => {
    if (btn.disabled) return;
    clearInterval(timer);
    Sound.pop();
    body.innerHTML = '';
    body.appendChild(blogTpl.content.cloneNode(true));
    initBlog(body);
    const rec = WM.wins.blog;
    if (rec && rec.pendingScroll) setTimeout(() => scrollToPost(rec.pendingScroll, true), 200);
  };
  btn.addEventListener('click', enter);
  sp.addEventListener('dblclick', enter);
}

function scrollToPost(sel, instant) {
  const t = document.querySelector(sel);
  if (!t) return;
  const win = t.closest('.win');
  if (win) {
    const body = $('.win-body', win);
    const top = t.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
    body.scrollTo({ top: Math.max(0, top - 10), behavior: instant ? 'auto' : 'smooth' });
  } else t.scrollIntoView({ behavior: 'smooth' });
}

/* ---------------------------------------------------------------- 博客初始化 */
const FORTUNES = [
  ['上上签', '问问我', '今日诸事大吉，宜发红包、宜抢第一口蛋糕。'],
  ['上签', '甜蜜暴击', '今天你的表白成功率 92%，约会记得订烛光位。'],
  ['上签', '考试必过', '逢考必过，导师看了都想给你加分。'],
  ['中签', '稳步向前', '不大起大落的一天，适合把拖了很久的事做完一件。'],
  ['中签', '记得喝水', '多喝热水，多加餐，胖了也快乐。'],
  ['中签', '有人在偷偷想你', '某个朋友圈点赞你三次以上的人，今天想起你了。'],
  ['下签', '宜吃甜', '今天运势一般，但蛋糕管够，坏心情可以被糖分覆盖。'],
  ['下签', '不宜熬夜', '过了十二点不睡，明天会被黑眼圈反噬，早点睡。'],
  ['下签', '宜抱团取暖', '一个人扛不动的事，找朋友说说就好。'],
  ['神签', '心想事成', '你今天心里那件很想要的事，会有进展的。']
];
const WISHES = ['年年有今日，岁岁有今朝', '愿你眼里有光，心中有爱', '吃饭不胖，熬夜不秃', '烦恼一键清空，快乐无限续杯',
  '学业事业双开花', '钱包鼓鼓，存款多多', '被偏爱，被记得', '平安到degrees', '吃不胖的体质，好运爆棚的运气',
  '所求皆如愿，所行化坦途', '做一个有趣的人，也被有趣的人喜欢', '生日快乐，也快乐地长大'];

function initBlog(body) {
  const root = $('#blogRoot', body);
  const win = root.closest('.win');
  const bodyBox = $('.win-body', win);

  /* --- 跑马灯：复制一份文字实现无缝滚动 --- */
  const mi = $('.marquee-inner', root);
  if (mi && mi.children.length === 1) mi.appendChild(mi.children[0].cloneNode(true));

  /* --- 导航 --- */
  $$('.nav a, .links a', root).forEach(a => {
    a.addEventListener('click', e => {
      const h = a.getAttribute('href');
      if (h && h.startsWith('#')) {
        e.preventDefault();
        const t = root.querySelector(h);
        if (t) bodyBox.scrollTo({ top: t.offsetTop - 8, behavior: 'smooth' });
      }
    });
  });

  /* --- 计数器 --- */
  renderCounters();

  /* --- 倒计时 --- */
  const cd = $('#cdText', root);
  if (cd) {
    const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const b = new Date(now.getFullYear(), 11, 21);          // 生日：12月21日
    let next = b; if (next < today) next = new Date(now.getFullYear() + 1, 11, 21);
    const days = Math.round((next - today) / 86400000);
    cd.textContent = days === 0 ? '今天就是生日！' : '还有 ' + days + ' 天';
  }

  /* --- 音乐盒 --- */
  const list = $('#playlist', root);
  if (list) {
    TRACKS.forEach((t, i) => {
      const li = document.createElement('li');
      li.dataset.i = i;
      li.innerHTML = '<span>' + t.name + '</span><span>' + fmtTime(t.dur) + '</span>';
      li.addEventListener('click', () => { Player.cur = i; Player.play(); });
      list.appendChild(li);
    });
  }
  $$('[data-mp]', root).forEach(b => {
    b.addEventListener('click', () => {
      const a = b.dataset.mp;
      if (a === 'play') Player.toggle();
      if (a === 'next') Player.next();
      if (a === 'prev') Player.prev();
      if (a === 'stop') Player.stop();
    });
  });
  Player.syncUI();

  /* --- 留言簿 --- */
  renderGuestbook(root);

  /* --- 相片簿 --- */
  renderAlbum(root);
  const zone = $('#albumZone', root), input = $('#albumInput', root);
  if (zone && input) {
    zone.addEventListener('click', () => input.click());
    zone.addEventListener('keydown', e => { if (e.key === 'Enter') input.click(); });
    ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.style.borderColor = '#c8202a'; }));
    ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.style.borderColor = ''; }));
    zone.addEventListener('drop', e => {
      const files = Array.prototype.slice.call(e.dataTransfer.files || []).filter(f => /^image\//.test(f.type));
      if (files.length) addAlbumPhotos(root, files);
    });
    input.addEventListener('change', () => {
      const files = Array.prototype.slice.call(input.files || []);
      if (files.length) addAlbumPhotos(root, files);
      input.value = '';
    });
  }

  /* --- 抽签 --- */
  const fBtn = $('#btnFortune', root);
  if (fBtn) fBtn.addEventListener('click', () => {
    const f = pick(FORTUNES);
    $('#fRank', root).textContent = f[0];
    $('#fWord', root).textContent = f[1];
    $('#fNote', root).textContent = f[2];
    Sound.pop(); burstConfetti(root, .5, .2);
  });
  const wg = $('#wishGrid', root);
  if (wg) WISHES.forEach(w => {
    const d = document.createElement('div'); d.className = 'wish-chip'; d.textContent = '✦ ' + w;
    d.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(w); d.style.background = 'linear-gradient(180deg,#ffe9a8,#e8c15a)'; });
    wg.appendChild(d);
  });

  /* --- 顶部按钮 --- */
  const songBtn = $('#btnSong', root);
  if (songBtn) songBtn.addEventListener('click', () => { Player.cur = 0; Player.play(); });
  const wishBtn = $('#btnWish', root);
  if (wishBtn) wishBtn.addEventListener('click', () => { burstConfetti(root, .5, 0); Sound.pop(); });
  const topBtn = $('#btnTop', root);
  if (topBtn) topBtn.addEventListener('click', () => bodyBox.scrollTo({ top: 0, behavior: 'smooth' }));
  const eggBtn = $('#btnEgg', root);
  if (eggBtn) eggBtn.addEventListener('click', () => {
    burstConfetti(root, .5, 0);
    modal('彩蛋', '<div class="big">🥚</div><div style="text-align:center;line-height:2">' +
      '恭喜发现隐藏彩蛋！<br>问问说：谢谢你这么认真地翻到了这里。<br>' +
      '<span style="color:#8e1b16">再点一次「祝问问生日快乐」试试～</span></div>');
  });

  /* --- 灯箱 --- */
  const lb = $('#lightbox', root);
  if (lb) {
    lb.addEventListener('click', e => { if (e.target === lb || e.target.classList.contains('lb-close')) lb.hidden = true; });
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && lb) lb.hidden = true; });

  /* --- 特效画布 --- */
  initFX(root);
  if (!blogReady) blogReady = true;
}

/* ---------------------------------------------------------------- 计数器 */
function renderCounters() {
  const c = LS.get(K_CNT, { all: 0, day: 0, dayStr: '', nth: 0 });
  const d = new Date(), ds = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  if (c.dayStr !== ds) { c.day = 0; c.dayStr = ds; }
  c.all = (c.all || 0) + 1; c.day = (c.day || 0) + 1; c.nth = (c.nth || 0) + 1;
  LS.set(K_CNT, c);
  const set = (id, v) => { const e = document.getElementById(id); if (e) animateNum(e, v); };
  set('cntToday', c.day); set('cntAll', c.all); set('cntNth', c.nth);
  set('footToday', c.day);
  const note = document.getElementById('cntNote');
  if (note) note.textContent = '已有 ' + c.all + ' 位朋友来过小屋';
  const bar = document.getElementById('cntBar');
  if (bar) setTimeout(() => { bar.style.width = Math.min(100, 20 + (c.all % 80) * 1.2) + '%'; }, 120);
}
function animateNum(el, to) {
  el.textContent = to;                      // 先落最终值
  const from = 0, dur = 900, stepMs = 30;
  const t0 = Date.now();
  const id = setInterval(() => {
    const p = Math.min(1, (Date.now() - t0) / dur);
    el.textContent = p >= 1 ? to : Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
    if (p >= 1) clearInterval(id);
  }, stepMs);
}

/* ---------------------------------------------------------------- 留言簿 */
function readMessages() { return LS.get(K_MSG, []) || []; }
function writeMessages(list) { return LS.set(K_MSG, list); }

function renderGuestbook(root) {
  const list = $('#gList', root);
  if (!list) return;
  const msgs = readMessages();
  list.innerHTML = '';
  $('#gTotal', root).textContent = msgs.length;
  $('#blessCount', root).textContent = msgs.length;
  const emptyHint = $('#gEmpty', root);
  if (emptyHint) emptyHint.style.display = 'none';

  /* 留言簿空时，展示问问自己的开场白 */
  const shown = msgs.length ? msgs : [{
    id: 'seed', name: '问问', face: '🎂', tag: '生日快乐', timeStr: '博客开张第一天',
    text: '生日屋刚开张，留言簿还是空的～你们谁先来给我写一句？',
    photos: [], seed: true
  }];

  shown.forEach(m => {
    const li = document.createElement('li');
    li.className = 'gitem';
    const photos = (m.photos || []).map(id => PHOTOS[id]).filter(Boolean);
    li.innerHTML =
      '<div class="g-face">' + (m.face || '😀') + '</div>' +
      '<div class="g-main"><div class="g-top">' +
        '<span class="g-name">' + esc(m.name) + '</span>' +
        '<span class="g-tag">' + esc(m.tag || '生日快乐') + '</span>' +
        '<span class="g-time">' + esc(m.timeStr || '') + '</span></div>' +
      '<p class="g-text">' + esc(m.text) + '</p>' +
      (photos.length ? '<div class="g-imgs">' + photos.map(p => '<img src="' + p.data + '" alt="留言配图">').join('') + '</div>' : '') +
      '</div>' +
      (m.seed ? '' : '<span class="g-del" title="删除">✕</span>');
    if (!m.seed) {
      li.querySelector('.g-del').addEventListener('click', async () => {
        if (!confirm('删除「' + m.name + '」的这条留言？')) return;
        for (const id of (m.photos || [])) await PhotoStore.del(id);
        writeMessages(readMessages().filter(x => x.id !== m.id));
        renderGuestbook(root); renderThanks(root); updatePhotoCount(root);
      });
    }
    li.querySelectorAll('.g-imgs img').forEach(img => {
      img.addEventListener('click', () => openLightbox(root, img.src));
    });
    list.appendChild(li);
  });

  renderThanks(root);
  updatePhotoCount(root);
}

function updatePhotoCount(root) {
  const album = LS.get(K_ALBUM, []) || [];
  const total = Object.keys(PHOTOS).length;
  const el = $('#photoCount', root);
  if (el) el.textContent = total;
}

function renderThanks(root) {
  const box = $('#thanksBox', root);
  if (!box) return;
  const msgs = readMessages();
  const names = ['爸爸妈妈', '同窗好友'];
  msgs.forEach(m => names.push(m.name));
  box.innerHTML = names.map(n => '<span>' + esc(n) + '</span>').join('');
}

function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* 留言表单 */
function initGuestForm(root) {
  const form = $('#guestForm', root);
  if (!form) return;
  const filesInput = $('#gFiles', root), preview = $('#gPreview', root);
  let picked = [];

  filesInput.addEventListener('change', () => {
    picked = Array.prototype.slice.call(filesInput.files || []).filter(f => /^image\//.test(f.type)).slice(0, 3);
    preview.innerHTML = picked.map(f => '<img alt="预览">').join('');
    const imgs = preview.querySelectorAll('img');
    picked.forEach((f, i) => { const r = new FileReader(); r.onload = e => { imgs[i].src = e.target.result; }; r.readAsDataURL(f); });
  });

  $('#gReset', root).addEventListener('click', () => {
    form.reset(); picked = []; preview.innerHTML = '';
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#gName', root).value.trim();
    const text = $('#gText', root).value.trim();
    if (!name || !text) { alert('名字和留言都要写哦～'); return; }
    const btn = $('#gSubmit', root);
    btn.disabled = true; btn.textContent = '正在保存…';
    const ids = [];
    try {
      for (const f of picked) {
        const data = await shrinkImage(f);
        const id = uid();
        await PhotoStore.put({ id: id, data: data, ts: Date.now(), kind: 'msg' });
        ids.push(id);
      }
    } catch (err) { console.warn(err); toast(err && err.message ? err.message : '配图没存上，留言已保存'); }
    const d = new Date();
    const msg = {
      id: uid(), name: name, text: text,
      face: $('#gFace', root).value, tag: $('#gTag', root).value,
      photos: ids, ts: Date.now(),
      timeStr: d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes())
    };
    const list = readMessages(); list.unshift(msg); writeMessages(list);
    await refreshPhotos();
    form.reset(); picked = []; preview.innerHTML = '';
    btn.disabled = false; btn.textContent = '提 交 留 言';
    renderGuestbook(root);
    Sound.pop();
    toast('留言已保存到这台电脑 ✦');
    burstConfetti(root, .5, 0);
  });
}

/* ---------------------------------------------------------------- 相片簿 */
function readAlbum() { return LS.get(K_ALBUM, []) || []; }

function renderAlbum(root) {
  const grid = $('#albumGrid', root);
  if (!grid) return;
  const album = readAlbum();
  grid.innerHTML = '';
  album.forEach(item => {
    const p = PHOTOS[item.pid];
    if (!p) return;
    const fig = document.createElement('figure');
    fig.className = 'film-item';
    fig.innerHTML = '<img src="' + p.data + '" alt="照片"><figcaption>' + esc(item.name || '照片') + '</figcaption>' +
                    '<span class="film-del" title="删除">✕</span>';
    fig.querySelector('img').addEventListener('click', () => openLightbox(root, p.data));
    fig.querySelector('.film-del').addEventListener('click', async () => {
      if (!confirm('删除这张照片？')) return;
      await PhotoStore.del(item.pid);
      writeAlbum(readAlbum().filter(x => x.pid !== item.pid));
      await refreshPhotos();
      renderAlbum(root); updatePhotoCount(root);
    });
    grid.appendChild(fig);
  });
  const empty = $('#albumEmpty', root);
  if (empty) empty.style.display = album.length ? 'none' : '';
}
function writeAlbum(l) { return LS.set(K_ALBUM, l); }

async function addAlbumPhotos(root, files) {
  const album = readAlbum();
  let ok = 0;
  for (const f of files) {
    try {
      const data = await shrinkImage(f, 1000);
      const pid = uid();
      await PhotoStore.put({ id: pid, data: data, ts: Date.now(), kind: 'album' });
      album.unshift({ pid: pid, name: f.name || '照片', ts: Date.now() });
      ok++;
    } catch (e) {
      console.warn(e);
      toast(e && e.message ? e.message : '这张照片存不下了');
    }
  }
  writeAlbum(album);
  await refreshPhotos();
  renderAlbum(root); updatePhotoCount(root);
  Sound.pop();
  if (ok) toast('已放进相片簿 ' + ok + ' 张照片');
}

function openLightbox(root, src) {
  const lb = $('#lightbox', root) || $('#lightbox');
  if (!lb) return;
  $('img', lb).src = src;
  lb.hidden = false;
}

/* ---------------------------------------------------------------- 图片压缩 */
function shrinkImage(file, max) {
  max = max || 900;
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        let w = img.naturalWidth, h = img.naturalHeight;
        const sc = Math.min(1, max / Math.max(w, h));
        w = Math.round(w * sc); h = Math.round(h * sc);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const cx = c.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h);
        cx.drawImage(img, 0, 0, w, h);
        try { res(c.toDataURL('image/jpeg', 0.85)); } catch (e) { res(fr.result); }
      };
      img.onerror = rej;
      img.src = fr.result;
    };
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}

/* ---------------------------------------------------------------- 特效画布 */
function initFX(root) {
  const canvas = $('#fxCanvas', root);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
  const items = [];
  const ICONS = ['lantern', 'fu', 'coin'];

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function spawn(initial) {
    const type = pick(ICONS);
    items.push({
      type: type,
      x: rnd(-20, W + 20), y: initial ? rnd(-H, H) : -40,
      s: type === 'coin' ? rnd(.5, .8) : rnd(.6, 1.15),
      vy: rnd(.35, .95), vx: rnd(-.25, .25),
      rot: rnd(0, 6.28), vr: rnd(-.012, .012), sw: rnd(6, 20), ph: rnd(0, 6.28)
    });
  }
  for (let i = 0; i < 16; i++) spawn(true);

  let particles = [];
  function burst(ratio, ratioY) {
    const x = W * (ratio === undefined ? .5 : ratio);
    const y = H * (ratioY === undefined ? 0 : ratioY);
    for (let i = 0; i < 70; i++) {
      particles.push({
        x: x, y: y, vx: rnd(-6, 6), vy: rnd(-8, -1),
        w: rnd(5, 11), h: rnd(4, 9), rot: rnd(0, 6.28), vr: rnd(-.2, .2),
        c: pick(['#d8232b', '#e8c15a', '#f0a3ab', '#ffe9a8', '#a5151b']), life: 1
      });
    }
  }
  root._burst = burst;

  function drawItem(it, t) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.translate(it.x, it.y);
    ctx.rotate(it.rot);
    ctx.scale(it.s, it.s);
    if (it.type === 'lantern') {
      ctx.fillStyle = 'rgba(200,32,42,.92)';
      ctx.beginPath(); ctx.ellipse(0, 0, 11, 13, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(232,193,90,.95)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
      ctx.fillStyle = '#e8c15a';
      ctx.fillRect(-5, -14, 10, 3); ctx.fillRect(-5, 11, 10, 3);
      ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(0, 21); ctx.stroke();
    } else if (it.type === 'fu') {
      ctx.fillStyle = 'rgba(168,18,25,.94)';
      ctx.fillRect(-8, -10, 16, 20);
      ctx.strokeStyle = 'rgba(232,193,90,.9)'; ctx.lineWidth = 1; ctx.strokeRect(-6, -8, 12, 16);
      ctx.fillStyle = '#ffe9a8';
      ctx.font = '10px "楷体","KaiTi",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('福', 0, 1);
    } else {
      ctx.fillStyle = 'rgba(232,193,90,.95)';
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#a5151b';
      ctx.font = '8px "楷体",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('喜', 0, 1);
    }
    ctx.restore();
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(48, now - last) / 16.67; last = now;
    const t = now / 1000;
    ctx.clearRect(0, 0, W, H);
    items.forEach((it, i) => {
      it.y += it.vy * dt;
      it.x += (it.vx + Math.sin(t + it.ph) * .5) * dt;
      it.rot += it.vr * dt;
      if (it.y > H + 30) { items[i] = null; }
      else drawItem(it, t);
    });
    for (let i = items.length - 1; i >= 0; i--) if (!items[i]) items.splice(i, 1);
    if (items.length < 16) spawn(false);

    particles = particles.filter(p => {
      p.x += p.vx; p.y += p.vy; p.vy += .22; p.rot += p.vr; p.life -= .006;
      if (p.life <= 0) return false;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore(); ctx.globalAlpha = 1;
      return true;
    });
    requestAnimationFrame(loop);
  }
  resize();
  window.addEventListener('resize', resize);
  requestAnimationFrame(loop);
}
function burstConfetti(root, rx, ry) {
  if (root && root._burst) root._burst(rx, ry);
}

/* ---------------------------------------------------------------- 音乐窗口 */
function openMusic() {
  if (WM.wins.music) { WM.focus('music'); return; }
  WM.create({
    id: 'music', title: '问问音乐盒', width: 380, height: 460,
    x: Math.max(20, window.innerWidth - 430), y: 90,
    icon: '<svg viewBox="0 0 48 48"><use href="#i-music"/></svg>',
    taskIcon: '<svg viewBox="0 0 48 48"><use href="#i-music"/></svg>',
    taskTitle: '音乐盒',
    build: body => {
      body.appendChild(musicTpl.content.cloneNode(true));
      const list = $('#mwList', body);
      TRACKS.forEach((t, i) => {
        const li = document.createElement('li');
        li.dataset.i = i;
        li.innerHTML = '<span>' + t.name + '</span><span>' + fmtTime(t.dur) + '</span>';
        li.addEventListener('click', () => { Player.cur = i; Player.play(); });
        list.appendChild(li);
      });
      $$('[data-mp]', body).forEach(b => b.addEventListener('click', () => {
        const a = b.dataset.mp;
        if (a === 'play') Player.toggle();
        if (a === 'next') Player.next();
        if (a === 'prev') Player.prev();
        if (a === 'stop') Player.stop();
      }));
      Player.syncUI();
    }
  });
}

/* ---------------------------------------------------------------- 启动 */
const spl      = document.getElementById('tpl-splash');
const blogTpl  = document.getElementById('tpl-blog');
const musicTpl = document.getElementById('tpl-music');

refreshPhotos().then(() => {
  /* 留言表单初始化需要在博客 DOM 存在后进行，这里做一次代理 */
});
document.addEventListener('DOMContentLoaded', () => {
  initDesktop();
  /* 钩住留言表单：博客克隆进 DOM 后再绑定 */
  const observer = new MutationObserver(() => {
    const form = document.querySelector('#guestForm');
    if (form && !form.dataset.bound) { form.dataset.bound = '1'; initGuestForm(form.closest('#blogRoot')); }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  /* 直达：?auto=blog 直接打开博客，?fast=1 跳过开屏动画（分享链接 / 调试用） */
  if (/[?&]auto=blog/.test(location.search)) {
    setTimeout(() => openBlog(location.hash && location.hash !== '#' ? location.hash : null), 120);
  }
});
})();
