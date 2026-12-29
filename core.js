'use strict';
/* UI共通基盤: 画面遷移・状態保存・音声・効果音・紙吹雪・ホーム/レベル/ごほうび/シール画面 */
const $ = (id) => document.getElementById(id);
const L = window.AsobiLogic;

const Core = {
  state: null,
  games: {},   // games.js / games_action.js が登録: {id: {title, icon, roomClass, levelName(i), howto?, start(root, level, session)}}
               // howto=あそびかたの案内 [[絵文字, 文, 読み上げ用の文?], ...]（あればレベル選択に「あそびかた」ボタンが出る）
               // 文に記号・絵文字（◀ ❗ ● など）が入るときは、ことばに言い換えた読み上げ用の文を3つ目に書く
               // keyHint=キーボード操作の案内（PCのときだけ、ゲームの下と「あそびかた」に出る）
  current: null, // {gameId, level, session}
  _session: 0, // ゲームセッション世代。画面遷移で無効化し、古いsetTimeoutからのsetCleared等を弾く

  // ─── 状態 ───
  load() {
    // 破損・部分欠落・将来のゲーム追加(キー不足)に耐えるよう、常にinitialStateへマージする
    let parsed = null;
    try { parsed = JSON.parse(localStorage.getItem('asobi-v1')); } catch (_) {}
    if (!parsed || typeof parsed !== 'object') parsed = {};
    const d = L.initialState();
    this.state = {
      ...d,
      ...parsed,
      stickers: Array.isArray(parsed.stickers) ? parsed.stickers : d.stickers,
      levels: { ...d.levels, ...(parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {}) },
    };
    if (typeof this.state.sound !== 'boolean') this.state.sound = true;
  },
  save() { try { localStorage.setItem('asobi-v1', JSON.stringify(this.state)); } catch (_) {} },

  // ─── PC（マウス・キーボード） ───
  isPC() { try { return matchMedia('(hover: hover) and (pointer: fine)').matches; } catch (_) { return false; } },
  // 指で触る前提の案内を、PCではマウスのことばに言い換える
  t(text) {
    if (!this.isPC()) return text;
    return text.replace('がめんを ゆびで さわると', 'マウスを うごかすと')
      .replace('ゆびで うごかして', 'マウスで うごかして')
      .replace(/タッチ/g, 'クリック');
  },
  keysDown: new Set(), // いま押されているキー（ゲームが使うキーだけ）
  _keys: null,
  // 各ゲームが呼ぶ: {KeyboardEvent.code: 関数}。画面を離れると session が変わり、自動で効かなくなる
  bindKeys(session, map) { this._keys = { session, map }; },
  onKeydown(e) {
    if (e.key === 'Meta') this.keysDown.clear(); // macOSは⌘を押しているあいだ、ほかのキーを離したことを知らせない
    if (e.ctrlKey || e.altKey || e.metaKey) return; // ブラウザのショートカットを邪魔しない
    if (e.code === 'Escape') { // 画面の「もどる」「やめる」を押したのと同じ
      const back = document.querySelector('.screen:not([hidden]) .back-btn, .screen:not([hidden]) #btn-reward-home');
      if (back && !e.repeat) back.click();
      return;
    }
    const fn = this._keys && this._keys.session === this._session && this._keys.map[e.code];
    if (!fn) return;
    if (e.code === 'Space' && document.activeElement && document.activeElement.matches('.back-btn')) return; // Tabで「やめる」を選んでいるとき
    e.preventDefault(); // 画面のスクロールと、直前に押したボタンがもう一度押されるのを防ぐ
    this.keysDown.add(e.code);
    fn(e);
  },
  onKeyup(e) { if (this.keysDown.delete(e.code)) e.preventDefault(); },

  // ─── 画面遷移 ───
  show(id) {
    document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== id; });
    window.scrollTo(0, 0);
  },

  // ─── 音 ───
  // force=音オフでも読む（「よんでもらう」ボタンのように、本人が読み上げを頼んだとき）
  speech(text, force = false) {
    if (!this.state.sound && !force) return;
    try {
      const u = new SpeechSynthesisUtterance(this.t(text));
      u.lang = 'ja-JP';
      const v = this.pickVoice();
      if (v) { // 見つからなければ端末の既定の声
        u.voice = v;
        if (v.lang) u.lang = v.lang.replace('_', '-'); // 声と言語の指定を食い違わせない
      }
      const tune = L.voiceTuning(v);
      u.pitch = tune.pitch;
      u.rate = tune.rate;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (_) { /* 非対応環境は無音でよい */ }
  },
  // ─── こえ えらび ───
  // 端末に入っている日本語の声から、自然な女性の声を優先して選ぶ（順位づけは logic.js の rankVoices）。
  // 「こえを かえる」で選んだ声は state.voice に覚える。同じ名前の声が複数ある端末があるので、
  // 名前だけでなく voiceURI と「同じものの何番目か」まで含めた鍵（voiceKeys）で見分ける
  _voices: [],
  refreshVoices() {
    try { this._voices = speechSynthesis.getVoices() || []; } catch (_) { this._voices = []; }
  },
  voiceList() {
    if (!this._voices.length) this.refreshVoices(); // 声の一覧は遅れて届く端末がある
    return L.rankVoices(this._voices, navigator.onLine !== false);
  },
  voiceKeys(list) {
    const seen = {};
    return list.map((v) => {
      const k = `${v.voiceURI || ''}|${v.name || ''}`;
      seen[k] = (seen[k] || 0) + 1;
      return seen[k] > 1 ? `${k}#${seen[k]}` : k;
    });
  },
  // いま使う声が list の何番目か（声が1つも無ければ -1）
  pickVoiceIndex(list) {
    if (!list.length) return -1;
    let i = this.voiceKeys(list).indexOf(this.state.voice);
    if (i < 0) i = list.findIndex((v) => v.name === this.state.voice); // 名前だけで覚えていた旧形式
    // 選んだ声が通信の要る声で、いま圏外なら、端末内のいちばん良い声で代わりに読む
    if (i >= 0 && !(navigator.onLine === false && list[i].localService === false)) return i;
    return 0;
  },
  pickVoice() {
    const list = this.voiceList();
    const i = this.pickVoiceIndex(list);
    return i < 0 ? null : list[i];
  },
  // 次の声に切り替えて、ためしに喋る。戻り値は表示用のラベル
  cycleVoice() {
    const list = this.voiceList();
    if (list.length < 2) return this.voiceLabel();
    const next = (this.pickVoiceIndex(list) + 1) % list.length; // 番号で進める（同じ名前の声が並んでいても止まらない）
    this.state.voice = this.voiceKeys(list)[next];
    this.save();
    this.speech('こんにちは！ いっしょに あそぼう', true);
    return this.voiceLabel();
  },
  voiceLabel() {
    const list = this.voiceList();
    const i = this.pickVoiceIndex(list);
    if (i < 0) return '';
    const variant = L.voiceVariant(list[i]); // 同じ名前の「拡張」「プレミアム」の声を見分けられるように
    return `${list[i].name}${variant ? '・' + variant : ''}（${i + 1}／${list.length}）`;
  },
  stopSpeech() { try { speechSynthesis.cancel(); } catch (_) {} },
  _audio: null,
  beep(freqs, dur = 0.12) { // freqs=[周波数...]を順に鳴らす簡易効果音
    if (!this.state.sound) return;
    try {
      this._audio = this._audio || new (window.AudioContext || window.webkitAudioContext)();
      const ctx = this._audio;
      // iOS Safariはバックグラウンド化・電話割り込み等でsuspendedになり自動復帰しないため毎回確認
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      freqs.forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.18, ctx.currentTime + i * dur);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (i + 1) * dur);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + i * dur);
        o.stop(ctx.currentTime + (i + 1) * dur);
      });
    } catch (_) {}
  },
  sfxTap() { this.beep([660]); },
  sfxGood() { this.beep([523, 659, 784]); },          // ドミソ
  sfxFanfare() { this.beep([523, 659, 784, 1047], 0.15); },
  praise() {
    const words = ['すご〜い！', 'やったね！', 'てんさい！', 'かんぺき！', 'じょうずだね！'];
    this.speech(words[Math.floor(Math.random() * words.length)]);
  },

  // ─── 紙吹雪 ───
  confetti(n = 24) {
    const layer = $('confetti-layer');
    const items = ['🎉', '⭐', '💛', '🌸', '✨'];
    for (let i = 0; i < n; i++) {
      const el = document.createElement('span');
      el.className = 'confetti';
      el.textContent = items[i % items.length];
      el.style.left = Math.random() * 100 + 'vw';
      el.style.animationDuration = 1.2 + Math.random() * 1.2 + 's';
      el.style.animationDelay = Math.random() * 0.4 + 's';
      layer.appendChild(el);
      setTimeout(() => el.remove(), 3000);
    }
  },

  // ─── ホーム ───
  renderHome() {
    this._session++; // 進行中ゲームの遅延タイマー(setCleared等)を無効化
    this.stopSpeech(); // あそびかたの読み上げ・ゲーム中の声を持ち越さない
    const rooms = $('rooms');
    rooms.innerHTML = '';
    for (const id of L.GAME_IDS) {
      const g = this.games[id];
      if (!g) continue;
      const btn = document.createElement('button');
      btn.className = `room-btn ${g.roomClass}`;
      const unlocked = this.state.levels[id]; // 全クリア時はMAX+1になる(=星が最大数つく)
      const stars = '⭐'.repeat(Math.min(unlocked - 1, L.MAX_LEVEL[id]));
      btn.innerHTML = `<span class="room-icon">${g.icon}</span>${g.title}<span class="room-stars">${stars || '　'}</span>`;
      btn.onclick = () => { this.sfxTap(); this.openLevels(id); };
      rooms.appendChild(btn);
    }
    $('sticker-count').textContent = this.state.stickers.length ? `×${this.state.stickers.length}` : '';
    $('btn-sound').textContent = this.state.sound ? '🔊' : '🔇';
    this.show('screen-home');
  },

  // ─── レベルせんたく ───
  openLevels(gameId) {
    const g = this.games[gameId];
    $('levels-title').textContent = `${g.icon} ${g.title}`;
    const wrap = $('levels');
    wrap.innerHTML = '';
    for (let lv = 1; lv <= L.MAX_LEVEL[gameId]; lv++) {
      const btn = document.createElement('button');
      btn.className = 'level-btn';
      const unlocked = lv <= this.state.levels[gameId];
      btn.disabled = !unlocked;
      btn.innerHTML = `<span>${g.levelName(lv)}</span><span class="lv-star">${unlocked ? (lv < this.state.levels[gameId] ? '⭐' : '▶') : '🔒'}</span>`;
      btn.onclick = () => { this.sfxTap(); this.startGame(gameId, lv); };
      wrap.appendChild(btn);
    }
    const howtoBtn = $('btn-howto');
    howtoBtn.hidden = !g.howto;
    howtoBtn.onclick = () => { this.sfxTap(); this.openHowto(gameId); };
    this._levelsBackTo = 'home';
    this.show('screen-levels');
  },

  // ─── あそびかた ───
  // 3歳は字を読めないので、絵文字＋ひらがなの短い文と、読み上げボタンで案内する（おとなが読んでもよい）
  openHowto(gameId) {
    const g = this.games[gameId];
    $('howto-title').textContent = `${g.icon} ${g.title}の あそびかた`;
    const list = $('howto-list');
    list.innerHTML = '';
    const rows = g.keyHint && this.isPC() ? [...g.howto, ['⌨️', g.keyHint]] : g.howto;
    for (const [icon, text] of rows) { // 3つ目（読み上げ用）は画面には出さない
      const li = document.createElement('li');
      const ico = document.createElement('span');
      ico.className = 'howto-ico';
      ico.textContent = icon;
      const body = document.createElement('span');
      body.textContent = this.t(text);
      li.appendChild(ico);
      li.appendChild(body);
      list.appendChild(li);
    }
    $('btn-howto-read').onclick = () => this.speech(g.howto.map((h) => h[2] || h[1]).join('。'), true);
    $('btn-howto-back').onclick = () => { this.stopSpeech(); this.sfxTap(); this.openLevels(gameId); };
    // こえを かえる: 端末に日本語の声が2つ以上あるときだけ出す
    const voiceBtn = $('btn-voice');
    const showVoice = (label) => { $('voice-name').textContent = label; };
    voiceBtn.hidden = this.voiceList().length < 2;
    $('voice-note').hidden = voiceBtn.hidden;
    showVoice(this.voiceLabel());
    voiceBtn.onclick = () => showVoice(this.cycleVoice());
    this.show('screen-howto');
  },

  // ─── ゲーム進行 ───
  startGame(gameId, level) {
    const session = ++this._session; // 新セッション開始。古いゲームの遅延タイマーはsession不一致で無効化される
    this.current = { gameId, level, session };
    $('game-root').innerHTML = '';
    $('game-root').dataset.game = gameId; // 大きな画面での並べ方をゲームごとに変える（style.css）
    $('game-progress').textContent = '';
    const hint = this.games[gameId].keyHint;
    $('key-hint').textContent = hint ? `⌨️ ${hint}` : '';
    $('key-hint').hidden = !hint || !this.isPC();
    this.keysDown.clear();
    this.show('screen-game');
    this.games[gameId].start($('game-root'), level, session);
  },
  // 各ゲームが呼ぶ: 進捗ドット表示（●=済 ○=未）。sessionはstart()で渡された値をそのまま渡す
  setProgress(done, total, session) {
    if (session !== this._session) return; // 画面遷移後に発火した古いタイマーを無視
    $('game-progress').textContent = '●'.repeat(done) + '○'.repeat(total - done);
  },
  // 各ゲームが呼ぶ: セットクリア。sessionはstart()で渡された値をそのまま渡す
  setCleared(session) {
    if (session !== this._session) return; // 「やめる」後や別ゲーム開始後の古いタイマーによる誤クリアを防ぐ
    this._session++; // ごほうび画面へ遷移した時点で、ゲーム側に残っている全ての遅延タイマーを一括無効化
    const { gameId, level } = this.current;
    this.state = L.recordClear(this.state, gameId, level);
    this.save();
    const last = this.state.stickers[this.state.stickers.length - 1];
    $('reward-sticker').textContent = last.emoji;
    this.sfxFanfare();
    this.confetti(36);
    this.speech('クリア！シールをもらったよ！');
    this.show('screen-reward');
  },

  // ─── シールずかん ───
  renderStickers() {
    const grid = $('sticker-grid');
    grid.innerHTML = '';
    const total = Math.max(12, Math.ceil(this.state.stickers.length / 4) * 4);
    for (let i = 0; i < total; i++) {
      const cell = document.createElement('div');
      const st = this.state.stickers[i];
      cell.className = 'sticker-cell' + (st ? '' : ' empty');
      cell.textContent = st ? st.emoji : '·';
      grid.appendChild(cell);
    }
    this.show('screen-stickers');
  },
};

// ─── イベント結線・初期化 ───
document.querySelectorAll('[data-back]').forEach((b) => {
  b.onclick = () => { Core.sfxTap(); Core.renderHome(); };
});
$('btn-stickers').onclick = () => { Core.sfxTap(); Core.renderStickers(); };
$('btn-reward-home').onclick = () => { Core.sfxTap(); Core.renderHome(); };
$('btn-sound').onclick = () => {
  Core.state.sound = !Core.state.sound;
  Core.save();
  $('btn-sound').textContent = Core.state.sound ? '🔊' : '🔇';
  if (Core.state.sound) Core.sfxGood();
};

document.addEventListener('keydown', (e) => Core.onKeydown(e));
document.addEventListener('keyup', (e) => Core.onKeyup(e));
document.addEventListener('contextmenu', () => Core.keysDown.clear()); // メニューが開くと、キーを離したことが届かない
window.addEventListener('blur', () => Core.keysDown.clear()); // 別の窓へ移ったとき、押しっぱなし扱いにしない

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

Core.load();
// 声の一覧は遅れて届く端末があるので、届いたら取り直す（iOSは最初から返るが、Chrome/Edgeは後から）
Core.refreshVoices();
try { speechSynthesis.onvoiceschanged = () => Core.refreshVoices(); } catch (_) {}
// games.jsのロード完了後にrenderHome（script順で保証されるが、games.js末尾でも呼ぶため二重初期化に注意）
window.Core = Core;
