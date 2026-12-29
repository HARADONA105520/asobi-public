'use strict';
// ゲームロジック純関数群。UMD形式でブラウザ(window.AsobiLogic)とnode:testの両方から使う
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AsobiLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // Fisher-Yates（rnd注入可・非破壊）
  function shuffle(arr, rnd = Math.random) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ─── A. えあわせ ───
  const MEMORY_LEVELS = [{ pairs: 2 }, { pairs: 3 }, { pairs: 4 }];
  // どうぶつ＋プリンセス＋昔話（絵文字だけで表すので画像素材は使わない）
  const MEMORY_POOL = ['🐰', '🐻', '🐱', '🐼', '👸', '🧜‍♀️', '🐷', '🐺', '🦊', '🐸'];

  function makeMemoryBoard(pool, pairCount, rnd = Math.random) {
    if (pairCount < 1 || pool.length < pairCount) throw new Error('pool不足');
    const faces = shuffle(pool, rnd).slice(0, pairCount);
    return shuffle(faces.concat(faces), rnd);
  }

  // ─── B. おかたづけ ───
  const SORT_COLORS = [
    { key: 'red',    label: 'あか',    css: '#e5647a' },
    { key: 'blue',   label: 'あお',    css: '#5a8ae0' },
    { key: 'yellow', label: 'きいろ',  css: '#e8c54a' },
    { key: 'green',  label: 'みどり',  css: '#6ac07a' },
  ];
  const SORT_SHAPES = [
    { key: 'circle',   label: 'まる' },
    { key: 'triangle', label: 'さんかく' },
    { key: 'square',   label: 'しかく' },
  ];
  const SORT_LEVELS = [
    { axis: 'color', rooms: 2, items: 4 },
    { axis: 'color', rooms: 3, items: 6 },
    { axis: 'shape', rooms: 3, items: 6 },
    { axis: 'both',  rooms: 4, items: 8 },
  ];

  function makeSortRound(levelIdx, rnd = Math.random) {
    const lv = SORT_LEVELS[levelIdx];
    let rooms, items = [];
    if (lv.axis === 'color') {
      const colors = shuffle(SORT_COLORS, rnd).slice(0, lv.rooms);
      rooms = colors.map((c) => ({ key: c.key, label: `${c.label}の おへや`, color: c.css, shape: null }));
      for (let i = 0; i < lv.items; i++) {
        const c = colors[i % colors.length];
        const s = SORT_SHAPES[Math.floor(rnd() * SORT_SHAPES.length)];
        items.push({ shape: s.key, color: c.css, roomKey: c.key });
      }
    } else if (lv.axis === 'shape') {
      const shapes = shuffle(SORT_SHAPES, rnd).slice(0, lv.rooms);
      rooms = shapes.map((s) => ({ key: s.key, label: `${s.label}の おへや`, color: null, shape: s.key }));
      for (let i = 0; i < lv.items; i++) {
        const s = shapes[i % shapes.length];
        const c = SORT_COLORS[Math.floor(rnd() * SORT_COLORS.length)];
        items.push({ shape: s.key, color: c.css, roomKey: s.key });
      }
    } else { // both: 2色×2形の4部屋
      const colors = shuffle(SORT_COLORS, rnd).slice(0, 2);
      const shapes = shuffle(SORT_SHAPES, rnd).slice(0, 2);
      rooms = [];
      for (const c of colors) for (const s of shapes) {
        rooms.push({ key: `${c.key}-${s.key}`, label: `${c.label}の ${s.label}`, color: c.css, shape: s.key });
      }
      for (let i = 0; i < lv.items; i++) {
        const c = colors[i % 2];
        const s = shapes[Math.floor(i / 2) % 2];
        items.push({ shape: s.key, color: c.css, roomKey: `${c.key}-${s.key}` });
      }
    }
    return { rooms, items: shuffle(items, rnd) };
  }

  // ─── C. かずのケーキやさん ───
  const CAKE_LEVELS = [{ max: 3 }, { max: 5 }, { max: 10 }];
  const CAKE_CUSTOMERS = ['🐷', '🐷', '🐷', '👧', '🐺', '👸', '🐰', '🐻']; // こぶた3きょうだい・赤ずきん等
  const CAKE_TOPPINGS = ['🍓', '🍒', '🫐', '🍊'];

  function makeCakeOrder(levelIdx, rnd = Math.random) {
    const max = CAKE_LEVELS[levelIdx].max;
    return {
      count: 1 + Math.floor(rnd() * max),
      customer: CAKE_CUSTOMERS[Math.floor(rnd() * CAKE_CUSTOMERS.length)],
      topping: CAKE_TOPPINGS[Math.floor(rnd() * CAKE_TOPPINGS.length)],
    };
  }

  function judgeCake(placed, ordered) {
    if (placed < ordered) return 'less';
    if (placed === ordered) return 'exact';
    return 'over';
  }

  // ─── D. おなじのど〜れ？ ───
  // group=同グループは「にてる」絵柄（レベル3で誤答に混ぜる）
  const FIND_CATALOG = [
    { id: 'p1', emoji: '👸🏻', group: 'princess' },
    { id: 'p2', emoji: '👸🏽', group: 'princess' },
    { id: 'p3', emoji: '🧝‍♀️', group: 'princess' },
    { id: 'm1', emoji: '🧜‍♀️', group: 'mermaid' },
    { id: 'm2', emoji: '🧜🏽‍♀️', group: 'mermaid' },
    { id: 'a1', emoji: '🐰', group: 'animal-w' },
    { id: 'a2', emoji: '🐹', group: 'animal-w' },
    { id: 'a3', emoji: '🐱', group: 'animal-w' },
    { id: 'b1', emoji: '🐻', group: 'animal-b' },
    { id: 'b2', emoji: '🐨', group: 'animal-b' },
    { id: 'b3', emoji: '🐼', group: 'animal-b' },
    { id: 'f1', emoji: '🐷', group: 'tale' },
    { id: 'f2', emoji: '🐺', group: 'tale' },
    { id: 'f3', emoji: '👧', group: 'tale' },
  ];
  const FIND_LEVELS = [{ choices: 2, similar: false }, { choices: 3, similar: false }, { choices: 4, similar: true }];

  function makeFindRound(levelIdx, rnd = Math.random) {
    const lv = FIND_LEVELS[levelIdx];
    const target = FIND_CATALOG[Math.floor(rnd() * FIND_CATALOG.length)];
    const sameGroup = FIND_CATALOG.filter((c) => c.group === target.group && c.id !== target.id);
    const otherGroup = FIND_CATALOG.filter((c) => c.group !== target.group);
    const wrongs = [];
    if (lv.similar && sameGroup.length) {
      wrongs.push(sameGroup[Math.floor(rnd() * sameGroup.length)]); // 類似を最低1つ
    }
    const pool = shuffle(otherGroup, rnd);
    while (wrongs.length < lv.choices - 1) wrongs.push(pool[wrongs.length]);
    return { target, choices: shuffle([target, ...wrongs], rnd) };
  }

  // ─── E. まほうの シューティング ───
  // 座標は論理単位（横0〜100）。boss=小さいおばけを全部たおした後に出る大きいおばけのHP（0=なし）
  const SHOOT_LEVELS = [
    { count: 6, speed: 9,  zig: 0,  bigEvery: 0, boss: 0, gap: 1.6 },
    { count: 8, speed: 12, zig: 12, bigEvery: 3, boss: 0, gap: 1.3 },
    { count: 9, speed: 14, zig: 16, bigEvery: 3, boss: 8, gap: 1.1 },
  ];

  // おばけの出現表: at=出現時刻(秒) x=横位置 hp=必要な命中数 zig=横ゆれ幅 phase=ゆれの位相
  function makeShootWave(levelIdx, rnd = Math.random) {
    const lv = SHOOT_LEVELS[levelIdx];
    const wave = [];
    for (let i = 0; i < lv.count; i++) {
      const big = lv.bigEvery > 0 && (i + 1) % lv.bigEvery === 0;
      wave.push({
        at: 0.6 + i * lv.gap,
        x: 14 + lv.zig + rnd() * (72 - lv.zig * 2), // 横ゆれしても画面の外に出ない範囲
        hp: big ? 2 : 1,
        zig: lv.zig,
        phase: rnd() * Math.PI * 2,
        speed: lv.speed,
      });
    }
    return wave;
  }

  // 円どうしの当たり判定
  function circleHit(ax, ay, bx, by, r) {
    const dx = ax - bx, dy = ay - by;
    return dx * dx + dy * dy <= r * r;
  }

  // ─── F. すごろく ───
  // dice=さいころの最大の目 cpu=ともだち(くまさん)と交代で進むか specials=とくべつマスの数
  const SUGOROKU_LEVELS = [
    { size: 12, dice: 3, cpu: false, specials: {} },
    { size: 20, dice: 6, cpu: true,  specials: { plus: 2, again: 2 } },
    { size: 30, dice: 6, cpu: true,  specials: { plus: 3, again: 2, back: 3, rest: 2 } },
  ];
  const SUGOROKU_PLUS = 2;  // 🌈 すすむマス
  const SUGOROKU_BACK = 2;  // 🍌 もどるマス

  // マスの種類の配列。[0]=start [size-1]=goal。とくべつマスは2〜size-3に重ならないよう置く
  function makeSugorokuBoard(levelIdx, rnd = Math.random) {
    const lv = SUGOROKU_LEVELS[levelIdx];
    const board = new Array(lv.size).fill('normal');
    board[0] = 'start';
    board[lv.size - 1] = 'goal';
    const slots = [];
    for (let i = 2; i <= lv.size - 3; i++) slots.push(i);
    const picked = shuffle(slots, rnd);
    let k = 0;
    for (const type of ['plus', 'again', 'back', 'rest']) {
      for (let n = 0; n < (lv.specials[type] || 0); n++) board[picked[k++]] = type;
    }
    return board;
  }

  function rollDice(max, rnd = Math.random) {
    return 1 + Math.floor(rnd() * max);
  }

  // ゴールを越えたらゴールで止まる（ぴったりでなくてよい）
  function sugorokuMove(pos, steps, size) {
    return Math.max(0, Math.min(size - 1, pos + steps));
  }

  // 止まったマスの効果。移動先のマスの効果は重ねて適用しない（連鎖・往復のループを作らない）
  function sugorokuLand(board, pos) {
    const type = board[pos];
    const size = board.length;
    if (type === 'plus') return { type, pos: sugorokuMove(pos, SUGOROKU_PLUS, size), again: false, rest: false };
    if (type === 'back') return { type, pos: sugorokuMove(pos, -SUGOROKU_BACK, size), again: false, rest: false };
    if (type === 'again') return { type, pos, again: true, rest: false };
    if (type === 'rest') return { type, pos, again: false, rest: true };
    return { type, pos, again: false, rest: false };
  }

  // ─── G. つみき おとし ───
  // ピースは1〜3マスの小さな つみき（4マス以上は使わない）。interval=1だん落ちる間隔(ms) goal=そろえる段数
  const DROP_SHAPES = {
    dot:    [[0, 0]],
    duo:    [[0, 0], [1, 0]],
    trio:   [[0, 0], [1, 0], [2, 0]],
    corner: [[0, 0], [1, 0], [0, 1]],
  };
  const DROP_COLORS = ['#f29bb0', '#8fb4f0', '#f0d264', '#8fd49c', '#c9a0e8', '#f5b27a'];
  const DROP_LEVELS = [
    { cols: 4, rows: 8,  pieces: ['dot', 'duo'],                   interval: 950, goal: 2 },
    { cols: 5, rows: 9,  pieces: ['dot', 'duo', 'trio', 'corner'], interval: 800, goal: 3 },
    { cols: 6, rows: 10, pieces: ['dot', 'duo', 'trio', 'corner'], interval: 550, goal: 5 },
  ];

  function dropEmptyBoard(cols, rows) {
    return Array.from({ length: rows }, () => new Array(cols).fill(null));
  }

  // 右へ90度まわし、左上に寄せる
  function dropRotate(cells) {
    const maxY = Math.max(...cells.map((c) => c[1]));
    const r = cells.map(([x, y]) => [maxY - y, x]);
    const minX = Math.min(...r.map((c) => c[0]));
    const minY = Math.min(...r.map((c) => c[1]));
    return r.map(([x, y]) => [x - minX, y - minY]);
  }

  function dropCollides(board, cells, px, py) {
    const rows = board.length, cols = board[0].length;
    return cells.some(([cx, cy]) => {
      const x = px + cx, y = py + cy;
      return x < 0 || x >= cols || y < 0 || y >= rows || board[y][x] !== null;
    });
  }

  function dropMerge(board, cells, px, py, color) {
    const b = board.map((row) => row.slice());
    for (const [cx, cy] of cells) b[py + cy][px + cx] = color;
    return b;
  }

  // そろった段を消し、上を詰める
  function dropClearLines(board) {
    const cols = board[0].length;
    const kept = board.filter((row) => row.some((c) => c === null));
    const cleared = board.length - kept.length;
    const fresh = Array.from({ length: cleared }, () => new Array(cols).fill(null));
    return { board: fresh.concat(kept), cleared };
  }

  function makeDropPiece(levelIdx, rnd = Math.random) {
    const names = DROP_LEVELS[levelIdx].pieces;
    const name = names[Math.floor(rnd() * names.length)];
    return {
      name,
      cells: DROP_SHAPES[name].map((c) => c.slice()),
      color: DROP_COLORS[Math.floor(rnd() * DROP_COLORS.length)],
    };
  }

  // ─── H. まほう バトル ───
  // enemyHp=あいての体力 interval=あいての こうげき間隔(ms) windup=こうげきの予告時間(ms)
  // guardProb=あいてが こうげき後に たてを出す確率 gauge=ひっさつに必要な ため数
  const FIGHT_LEVELS = [
    { enemy: '🐺', name: 'おおかみ', enemyHp: 6,  playerHp: 5, interval: 4200, windup: 1600, guardProb: 0,    gauge: 3 },
    { enemy: '👹', name: 'おに',     enemyHp: 10, playerHp: 5, interval: 3200, windup: 1200, guardProb: 0.35, gauge: 4 },
    { enemy: '🐲', name: 'ドラゴン', enemyHp: 14, playerHp: 5, interval: 2400, windup: 900,  guardProb: 0.5,  gauge: 4 },
  ];
  const FIGHT_SPECIAL_DMG = 3;

  // こうげきが届いたときの結果。ガード中は効かない（ひっさつ=pierceはガードを破る）
  function fightResolve(hp, dmg, guarding, pierce = false) {
    if (guarding && !pierce) return { hp, blocked: true };
    return { hp: Math.max(0, hp - dmg), blocked: false };
  }

  // ─── こえ（読み上げ）えらび ───
  // 読み上げは端末に入っている声（Web Speech API）を使う。端末ごとに声の顔ぶれが違うので、
  // 名前から「自然な女性の声」を優先して選ぶ。voices=[{name, lang, localService}]
  const VOICE_NATURAL = /natural|neural|premium|プレミアム/i;      // Edgeの Natural、iOS/macOSの プレミアム
  const VOICE_ENHANCED = /enhanced|拡張|高品質/i;                   // iOS/macOSで追加ダウンロードする声
  // 日本語表示のEdgeでは、声の名前が漢字で届く（七海=Nanami、圭太=Keita など）
  const VOICE_FEMALE = /nanami|aoi|mayu|shiori|kyoko|o-?ren|haruka|ayumi|sayaka|google|七海|碧衣|真夕|志織/i;
  const VOICE_MALE = /otoya|hattori|ichiro|keita|daichi|naoki|圭太|大智|直紀/i;
  const VOICE_NOVELTY = /eloquence|eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley/i; // iOSの機械的な声

  function isJapaneseVoice(v) {
    return /^ja([-_]|$)/i.test((v && v.lang) || '');
  }

  // 声の見分けに使う文字列＝名前＋voiceURI。iPhone・iPad では、ふつうの声と「拡張」「プレミアム」の声が
  // 同じ名前（どちらも Kyoko）で届き、違いは voiceURI（…compact… / …enhanced… / …premium…）にしか出ない
  function voiceText(v) {
    if (typeof v === 'string') return v;
    return v ? `${v.name || ''} ${v.voiceURI || ''}` : '';
  }

  // 名前だけでは区別できない声に付ける表示用のしるし（名前にすでに書いてあれば付けない）
  function voiceVariant(v) {
    const name = (v && v.name) || '';
    const uri = (v && v.voiceURI) || '';
    if (/premium/i.test(uri) && !VOICE_NATURAL.test(name)) return 'プレミアム';
    if (/enhanced/i.test(uri) && !VOICE_ENHANCED.test(name)) return '拡張';
    return '';
  }

  // 大きいほど良い。online=false（圏外）では通信が要る声を最下位にする
  function scoreVoice(v, online = true) {
    const n = voiceText(v);
    let s = 0;
    if (VOICE_NATURAL.test(n)) s += 100;
    if (VOICE_ENHANCED.test(n)) s += 60;
    if (VOICE_FEMALE.test(n)) s += 40;
    if (VOICE_MALE.test(n)) s -= 200;
    if (VOICE_NOVELTY.test(n)) s -= 100;
    if (!online && v.localService === false) s -= 1000;
    return s;
  }

  // 日本語の声だけを、良い順に並べて返す（同点は元の順＝端末の既定順を保つ）
  function rankVoices(voices, online = true) {
    return (voices || [])
      .filter(isJapaneseVoice)
      .map((v, i) => ({ v, i, s: scoreVoice(v, online) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.v);
  }

  // 声の高さと速さ。機械的な声は少し高めにすると やわらかく聞こえる。
  // もともと自然な声は いじりすぎると不自然になるので ほぼそのまま
  function voiceTuning(voice) { // voice=声そのもの（名前の文字列でもよい）
    const n = voiceText(voice);
    if (VOICE_NATURAL.test(n)) return { pitch: 1.05, rate: 0.95 };
    if (VOICE_ENHANCED.test(n)) return { pitch: 1.1, rate: 0.95 };
    return { pitch: 1.2, rate: 0.95 };
  }

  // ─── 進捗・シール ───
  const GAME_IDS =['memory', 'find', 'sort', 'cake', 'shoot', 'sugoroku', 'drop', 'fight'];
  const MAX_LEVEL = { memory: 3, find: 3, sort: 4, cake: 3, shoot: 3, sugoroku: 3, drop: 3, fight: 3 };
  const STICKER_POOL = ['🌟', '🌈', '🦄', '🍭', '🎀', '👑', '🧸', '🌸', '🍰', '🎠', '🪄', '💎', '🦋', '🌻'];

  function initialState() {
    return { stickers: [], levels: { memory: 1, find: 1, sort: 1, cake: 1, shoot: 1, sugoroku: 1, drop: 1, fight: 1 }, sound: true };
  }

  // クリア記録: シール1枚追加＋クリアしたのが現解放レベル以上なら次を解放。
  // 最終レベルをクリアすると levels[gameId] は MAX_LEVEL+1 になる（=全クリアの表現。
  // ホームの星が最大数つき、レベル選択でも最終レベルに⭐が表示される）
  function recordClear(state, gameId, clearedLevel, rnd = Math.random) {
    const s = JSON.parse(JSON.stringify(state));
    s.stickers.push({ emoji: STICKER_POOL[Math.floor(rnd() * STICKER_POOL.length)], game: gameId, at: Date.now() });
    if (clearedLevel >= s.levels[gameId]) {
      s.levels[gameId] = Math.min(clearedLevel + 1, MAX_LEVEL[gameId] + 1);
    }
    return s;
  }

  return {
    shuffle,
    MEMORY_LEVELS, MEMORY_POOL, makeMemoryBoard,
    SORT_LEVELS, SORT_COLORS, SORT_SHAPES, makeSortRound,
    CAKE_LEVELS, makeCakeOrder, judgeCake,
    FIND_CATALOG, FIND_LEVELS, makeFindRound,
    SHOOT_LEVELS, makeShootWave, circleHit,
    SUGOROKU_LEVELS, SUGOROKU_PLUS, SUGOROKU_BACK, makeSugorokuBoard, rollDice, sugorokuMove, sugorokuLand,
    DROP_SHAPES, DROP_COLORS, DROP_LEVELS, dropEmptyBoard, dropRotate, dropCollides, dropMerge, dropClearLines, makeDropPiece,
    FIGHT_LEVELS, FIGHT_SPECIAL_DMG, fightResolve,
    isJapaneseVoice, scoreVoice, rankVoices, voiceTuning, voiceVariant,
    GAME_IDS, MAX_LEVEL, STICKER_POOL, initialState, recordClear,
  };
});
