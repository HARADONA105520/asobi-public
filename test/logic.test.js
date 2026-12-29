'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../logic.js');

// 決定的な擬似乱数（テスト用）。Park-Miller LCGはseed=0が縮退する（常に0→負値を返し
// Math.random互換の[0,1)契約を破る）ため、seedを[1,2147483646]に正規化する
function seededRnd(seed = 1) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

test('shuffle: 要素が保存され、元配列を破壊しない', () => {
  const src = [1, 2, 3, 4, 5];
  const out = L.shuffle(src, seededRnd());
  assert.deepEqual([...out].sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual(src, [1, 2, 3, 4, 5]);
});

test('makeMemoryBoard: ペア数×2枚で全て2枚ずつ', () => {
  const board = L.makeMemoryBoard(['🐰', '🐻', '🐱', '🐼', '👸'], 3, seededRnd());
  assert.equal(board.length, 6);
  const counts = {};
  for (const f of board) counts[f] = (counts[f] || 0) + 1;
  assert.ok(Object.values(counts).every((c) => c === 2));
  assert.equal(Object.keys(counts).length, 3);
});

test('makeMemoryBoard: pool不足はthrow', () => {
  assert.throws(() => L.makeMemoryBoard(['🐰'], 2));
});

test('MEMORY_LEVELS: 3レベルでペア数2/3/4', () => {
  assert.deepEqual(L.MEMORY_LEVELS.map((l) => l.pairs), [2, 3, 4]);
});

test('makeSortRound: 全itemがいずれかのroomに属し、部屋数がレベル定義どおり', () => {
  for (let lv = 0; lv < L.SORT_LEVELS.length; lv++) {
    const r = L.makeSortRound(lv, seededRnd(lv + 1));
    assert.equal(r.rooms.length, L.SORT_LEVELS[lv].rooms);
    assert.equal(r.items.length, L.SORT_LEVELS[lv].items);
    const keys = new Set(r.rooms.map((x) => x.key));
    for (const it of r.items) {
      assert.ok(keys.has(it.roomKey), `item belongs: ${JSON.stringify(it)}`);
      assert.ok(it.shape && it.color); // SVG描画に必要
    }
  }
});

test('makeCakeOrder: レベル別上限内の注文数', () => {
  for (let i = 0; i < 50; i++) {
    assert.ok(L.makeCakeOrder(0, seededRnd(i)).count <= 3);
    assert.ok(L.makeCakeOrder(2, seededRnd(i)).count <= 10);
    assert.ok(L.makeCakeOrder(0, seededRnd(i)).count >= 1);
  }
});

test('judgeCake: less/exact/over判定', () => {
  assert.equal(L.judgeCake(2, 3), 'less');
  assert.equal(L.judgeCake(3, 3), 'exact');
  assert.equal(L.judgeCake(4, 3), 'over');
});

test('makeFindRound: 正解1つ＋レベル別選択肢数、レベル3は同グループの類似が混ざる', () => {
  const r1 = L.makeFindRound(0, seededRnd(1));
  assert.equal(r1.choices.length, 2);
  assert.equal(r1.choices.filter((c) => c.id === r1.target.id).length, 1);

  const r3 = L.makeFindRound(2, seededRnd(2));
  assert.equal(r3.choices.length, 4);
  // レベル3: 少なくとも1つの誤答が正解と同グループ（類似）
  const sameGroupWrong = r3.choices.some((c) => c.id !== r3.target.id && c.group === r3.target.group);
  assert.ok(sameGroupWrong);
});

test('recordClear: シール加算とレベル解放。既知レベルの再クリアで解放は進まない', () => {
  let s = L.initialState();
  assert.equal(s.stickers.length, 0);
  assert.equal(s.levels.memory, 1);
  s = L.recordClear(s, 'memory', 1);
  assert.equal(s.stickers.length, 1);
  assert.equal(s.levels.memory, 2); // レベル2解放
  s = L.recordClear(s, 'memory', 1); // 同レベル再クリア
  assert.equal(s.stickers.length, 2); // シールは増える
  assert.equal(s.levels.memory, 2);   // 解放は進まない
  s = L.recordClear(s, 'memory', 2);
  assert.equal(s.levels.memory, 3);
  s = L.recordClear(s, 'memory', 3); // 最終レベル
  assert.equal(s.levels.memory, 4);  // MAX+1=全クリアの表現（星が最大数つく）
  s = L.recordClear(s, 'memory', 3); // 全クリア後の再クリア
  assert.equal(s.levels.memory, 4);  // MAX+1で頭打ち
});

test('STICKER_POOL: シール絵柄が十分にある', () => {
  assert.ok(L.STICKER_POOL.length >= 12);
});

// ─── うごくゲーム4つ ───

test('ゲーム一覧: 全ゲームに最大レベルと初期レベルがあり、旧セーブに無いキーも初期値で補える', () => {
  for (const id of L.GAME_IDS) {
    assert.ok(L.MAX_LEVEL[id] >= 1, `MAX_LEVEL: ${id}`);
    assert.equal(L.initialState().levels[id], 1, `initial level: ${id}`);
  }
  assert.equal(L.SHOOT_LEVELS.length, L.MAX_LEVEL.shoot);
  assert.equal(L.SUGOROKU_LEVELS.length, L.MAX_LEVEL.sugoroku);
  assert.equal(L.DROP_LEVELS.length, L.MAX_LEVEL.drop);
  assert.equal(L.FIGHT_LEVELS.length, L.MAX_LEVEL.fight);
  // 新ゲームでもクリア記録とレベル解放が動く
  const s = L.recordClear(L.initialState(), 'shoot', 1);
  assert.equal(s.levels.shoot, 2);
});

test('makeShootWave: 数・出現順・横ゆれしても画面内', () => {
  for (let lv = 0; lv < L.SHOOT_LEVELS.length; lv++) {
    for (let seed = 1; seed <= 20; seed++) {
      const wave = L.makeShootWave(lv, seededRnd(seed));
      assert.equal(wave.length, L.SHOOT_LEVELS[lv].count);
      for (let i = 0; i < wave.length; i++) {
        const e = wave[i];
        if (i > 0) assert.ok(e.at > wave[i - 1].at, '出現時刻は昇順');
        assert.ok(e.hp === 1 || e.hp === 2);
        assert.ok(e.x - e.zig >= 7 && e.x + e.zig <= 93, `x=${e.x} zig=${e.zig}`);
      }
    }
  }
  // レベル1は全部1回で倒せる
  assert.ok(L.makeShootWave(0, seededRnd(3)).every((e) => e.hp === 1));
});

test('circleHit: 半径の内外', () => {
  assert.equal(L.circleHit(0, 0, 3, 4, 5), true);   // ちょうど半径
  assert.equal(L.circleHit(0, 0, 3, 4, 4.9), false);
  assert.equal(L.circleHit(10, 10, 10, 10, 1), true);
});

test('makeSugorokuBoard: 両端がstart/goal、とくべつマスの数がレベル定義どおり', () => {
  for (let lv = 0; lv < L.SUGOROKU_LEVELS.length; lv++) {
    for (let seed = 1; seed <= 20; seed++) {
      const cfg = L.SUGOROKU_LEVELS[lv];
      const b = L.makeSugorokuBoard(lv, seededRnd(seed));
      assert.equal(b.length, cfg.size);
      assert.equal(b[0], 'start');
      assert.equal(b[b.length - 1], 'goal');
      assert.equal(b[1], 'normal'); // 最初の1マス目はふつうのマス
      for (const type of ['plus', 'again', 'back', 'rest']) {
        assert.equal(b.filter((x) => x === type).length, cfg.specials[type] || 0, `${type} lv${lv + 1}`);
      }
      assert.equal(b.filter((x) => x === 'start').length, 1);
      assert.equal(b.filter((x) => x === 'goal').length, 1);
    }
  }
});

test('rollDice: 1〜最大の目', () => {
  const seen = new Set();
  const rnd = seededRnd(7);
  for (let i = 0; i < 300; i++) {
    const n = L.rollDice(6, rnd);
    assert.ok(n >= 1 && n <= 6);
    seen.add(n);
  }
  assert.equal(seen.size, 6);
  for (let i = 0; i < 50; i++) assert.ok(L.rollDice(3, rnd) <= 3);
});

test('sugorokuMove / sugorokuLand: 端で止まり、マスの効果は1回だけ', () => {
  assert.equal(L.sugorokuMove(10, 6, 12), 11); // ゴールを越えない
  assert.equal(L.sugorokuMove(1, -2, 12), 0);  // スタートより前に戻らない
  const board = ['start', 'normal', 'plus', 'back', 'again', 'rest', 'normal', 'goal'];
  assert.deepEqual(L.sugorokuLand(board, 1), { type: 'normal', pos: 1, again: false, rest: false });
  assert.equal(L.sugorokuLand(board, 2).pos, 2 + L.SUGOROKU_PLUS); // 行き先(again)の効果は重ねない
  assert.equal(L.sugorokuLand(board, 2).again, false);
  assert.equal(L.sugorokuLand(board, 3).pos, 3 - L.SUGOROKU_BACK);
  assert.equal(L.sugorokuLand(board, 4).again, true);
  assert.equal(L.sugorokuLand(board, 5).rest, true);
});

test('つみき: 4マス以上のピースは使わず、回しても形（マス数）が変わらない', () => {
  for (const [name, cells] of Object.entries(L.DROP_SHAPES)) {
    assert.ok(cells.length >= 1 && cells.length <= 3, name);
    let r = cells;
    for (let i = 0; i < 4; i++) {
      r = L.dropRotate(r);
      assert.equal(r.length, cells.length);
      assert.equal(Math.min(...r.map((c) => c[0])), 0); // 左上に寄っている
      assert.equal(Math.min(...r.map((c) => c[1])), 0);
    }
    // 4回まわすと元の形に戻る
    const key = (cs) => cs.map((c) => c.join(',')).sort().join('|');
    assert.equal(key(r), key(cells), name);
  }
  assert.deepEqual(L.dropRotate([[0, 0], [1, 0]]).sort(), [[0, 0], [0, 1]]); // よこ2 → たて2
});

test('つみき: 当たり判定・固定・段消し', () => {
  let b = L.dropEmptyBoard(4, 3);
  const duo = L.DROP_SHAPES.duo;
  assert.equal(L.dropCollides(b, duo, 0, 0), false);
  assert.equal(L.dropCollides(b, duo, 3, 0), true);  // 右かべ
  assert.equal(L.dropCollides(b, duo, -1, 0), true); // 左かべ
  assert.equal(L.dropCollides(b, duo, 0, 3), true);  // 床
  const b2 = L.dropMerge(b, duo, 0, 2, 'red');
  assert.equal(b[2][0], null); // 元の盤面は変えない
  assert.equal(b2[2][0], 'red');
  assert.equal(L.dropCollides(b2, duo, 1, 2), true); // 置いたつみきに当たる
  assert.equal(L.dropClearLines(b2).cleared, 0);
  b = L.dropMerge(b2, duo, 2, 2, 'blue');   // いちばん下の段がそろう
  b = L.dropMerge(b, [[0, 0]], 1, 1, 'green'); // 上の段に1つ
  const r = L.dropClearLines(b);
  assert.equal(r.cleared, 1);
  assert.equal(r.board.length, 3);
  assert.equal(r.board[2][1], 'green'); // 上の段が1段おりる
  assert.ok(r.board[0].every((c) => c === null));
  assert.ok(r.board[1].every((c) => c === null));
});

test('makeDropPiece: レベルで使える形だけが出て、どの盤面にも横幅が収まる', () => {
  for (let lv = 0; lv < L.DROP_LEVELS.length; lv++) {
    const cfg = L.DROP_LEVELS[lv];
    const rnd = seededRnd(lv + 5);
    for (let i = 0; i < 60; i++) {
      const p = L.makeDropPiece(lv, rnd);
      assert.ok(cfg.pieces.includes(p.name));
      assert.ok(L.DROP_COLORS.includes(p.color));
      assert.equal(L.dropCollides(L.dropEmptyBoard(cfg.cols, cfg.rows), p.cells, 0, 0), false);
    }
    assert.ok(cfg.goal >= 1 && cfg.cols >= 3);
  }
  // 取り出したピースを回しても、元の形の定義は変わらない
  const p = L.makeDropPiece(1, seededRnd(1));
  p.cells[0][0] = 99;
  assert.notEqual(L.DROP_SHAPES[p.name][0][0], 99);
});

test('fightResolve: ガードで防ぐ・ひっさつはガードを破る・体力は0未満にならない', () => {
  assert.deepEqual(L.fightResolve(5, 1, false), { hp: 4, blocked: false });
  assert.deepEqual(L.fightResolve(5, 1, true), { hp: 5, blocked: true });
  assert.deepEqual(L.fightResolve(5, L.FIGHT_SPECIAL_DMG, true, true), { hp: 2, blocked: false });
  assert.deepEqual(L.fightResolve(1, 3, false), { hp: 0, blocked: false });
});

test('rankVoices: 日本語だけを残し、自然な女性の声を先に、男性・機械的な声を後ろに', () => {
  const ios = [ // iPhoneでありがちな並び（既定順）
    { name: 'Kyoko', lang: 'ja-JP', localService: true },
    { name: 'Otoya', lang: 'ja-JP', localService: true },
    { name: 'Eddy (日本語（日本）)', lang: 'ja-JP', localService: true },
    { name: 'Samantha', lang: 'en-US', localService: true },
    { name: 'O-ren（拡張）', lang: 'ja-JP', localService: true },
    { name: 'Kyoko（プレミアム）', lang: 'ja-JP', localService: true },
  ];
  const names = L.rankVoices(ios).map((v) => v.name);
  assert.deepEqual(names, ['Kyoko（プレミアム）', 'O-ren（拡張）', 'Kyoko', 'Eddy (日本語（日本）)', 'Otoya']);
  assert.ok(!names.includes('Samantha')); // 英語の声は使わない
  assert.equal(L.rankVoices(ios)[0], ios[5]); // 元のオブジェクトをそのまま返す（utterance.voice に渡すため）

  const win = [
    { name: 'Microsoft Ichiro - Japanese (Japan)', lang: 'ja-JP', localService: true },
    { name: 'Microsoft Haruka - Japanese (Japan)', lang: 'ja-JP', localService: true },
    { name: 'Microsoft Nanami Online (Natural) - Japanese (Japan)', lang: 'ja-JP', localService: false },
    { name: 'Microsoft Keita Online (Natural) - Japanese (Japan)', lang: 'ja-JP', localService: false },
  ];
  assert.match(L.rankVoices(win, true)[0].name, /Nanami/);
  assert.match(L.rankVoices(win, false)[0].name, /Haruka/); // 圏外では端末内の声
  // 日本語表示のEdge: 名前が漢字で届く。女性の声（七海）を先に、男性（圭太）を後ろに
  const edgeJa = [
    { name: 'Microsoft Ayumi - Japanese (Japan)', lang: 'ja-JP', localService: true },
    { name: 'Microsoft 圭太 Online (Natural) - Japanese (Japan)', lang: 'ja-JP', localService: false },
    { name: 'Microsoft 七海 Online (Natural) - Japanese (Japan)', lang: 'ja-JP', localService: false },
  ];
  assert.deepEqual(L.rankVoices(edgeJa).map((v) => v.name.split(' ')[1]), ['七海', 'Ayumi', '圭太']);
  // iPhone・iPad: 「拡張」「プレミアム」の声も同じ名前 Kyoko で届き、違いは voiceURI にしか出ない
  // （以前、名前だけで見分けていて「こえを かえる」が1つ目から進まなかった）
  const iosDup = [
    { name: 'Kyoko', voiceURI: 'com.apple.voice.compact.ja-JP.Kyoko', lang: 'ja-JP', localService: true },
    { name: 'Eddy (日本語（日本）)', voiceURI: 'com.apple.eloquence.ja-JP.Eddy', lang: 'ja-JP', localService: true },
    { name: 'Kyoko', voiceURI: 'com.apple.voice.enhanced.ja-JP.Kyoko', lang: 'ja-JP', localService: true },
    { name: 'Kyoko', voiceURI: 'com.apple.voice.premium.ja-JP.Kyoko', lang: 'ja-JP', localService: true },
  ];
  assert.deepEqual(L.rankVoices(iosDup).map((v) => v.voiceURI.split('.')[2]), ['voice', 'voice', 'voice', 'eloquence']); // 機械的な声は最後
  assert.deepEqual(L.rankVoices(iosDup).slice(0, 3).map((v) => v.voiceURI.split('.')[3]), ['premium', 'enhanced', 'compact']);
  assert.deepEqual(iosDup.map(L.voiceVariant), ['', '', '拡張', 'プレミアム']);
  assert.equal(L.voiceVariant({ name: 'Kyoko（拡張）', voiceURI: 'com.apple.voice.enhanced.ja-JP.Kyoko' }), ''); // 名前に書いてあれば重ねない
  assert.equal(L.voiceVariant(undefined), '');
  assert.equal(L.voiceTuning(iosDup[3]).pitch, 1.05); // 声そのものを渡すと voiceURI も見る
  assert.equal(L.voiceTuning(iosDup[2]).pitch, 1.1);
  assert.equal(L.voiceTuning(iosDup[0]).pitch, 1.2);
  assert.deepEqual(L.rankVoices([]), []);
  assert.deepEqual(L.rankVoices(undefined), []);
  assert.equal(L.rankVoices([{ name: 'x', lang: 'ja_JP' }]).length, 1); // Androidの ja_JP 表記
  assert.equal(L.rankVoices([{ name: 'x', lang: 'jam' }]).length, 0);
});

test('voiceTuning: 機械的な声は高めに、自然な声はほぼそのまま。値は有効範囲内', () => {
  const plain = L.voiceTuning('Kyoko');
  const natural = L.voiceTuning('Microsoft Nanami Online (Natural)');
  assert.ok(plain.pitch > natural.pitch);
  for (const t of [plain, natural, L.voiceTuning(''), L.voiceTuning(undefined), L.voiceTuning('O-ren（拡張）')]) {
    assert.ok(t.pitch >= 0.5 && t.pitch <= 1.5);
    assert.ok(t.rate >= 0.8 && t.rate <= 1.1);
  }
});

test('FIGHT_LEVELS: 予告を見てから守れる長さがあり、レベルが上がるほど手ごわい', () => {
  for (const lv of L.FIGHT_LEVELS) {
    assert.ok(lv.windup >= 800, '予告が短すぎると3歳は守れない');
    assert.ok(lv.interval > lv.windup);
    assert.ok(lv.enemyHp > 0 && lv.playerHp > 0 && lv.gauge > 0);
    assert.ok(lv.guardProb >= 0 && lv.guardProb < 1);
  }
  assert.equal(L.FIGHT_LEVELS[0].guardProb, 0); // レベル1の相手は たてを出さない
  assert.ok(L.FIGHT_LEVELS[0].enemyHp < L.FIGHT_LEVELS[2].enemyHp);
});
