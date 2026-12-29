'use strict';
/* うごくゲーム4つ（シューティング・すごろく・つみきおとし・まほうバトル）のUI実装。
   Core（core.js）とAsobiLogic（logic.js）に依存。games.js より先に読み込む
   （games.js の末尾が Core.renderHome() を呼ぶので、その時点で全ゲームが登録済みである必要がある）。

   契約（core.js 参照）: start(root, level, session)。遅れて動く処理（setTimeout・requestAnimationFrame）は
   必ず session を確かめ、「やめる」後や別ゲーム開始後に画面や音を触らないこと。
   3歳向けの方針: 失敗で終わらせない。うまくいかなくても やり直せる・続けられる */
(() => {
  const L = window.AsobiLogic;
  const KANA_NUM = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく'];

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  // session が生きているときだけ動く setTimeout
  function makeLater(session) {
    return (fn, ms) => setTimeout(() => { if (session === Core._session) fn(); }, ms);
  }
  // CSSアニメーションを最初からやり直す
  function replay(node, cls) {
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  }

  // ─── E. まほうの シューティング ───
  Core.games.shoot = {
    title: 'まほうの シューティング', icon: '🪄', roomClass: 'room-shoot',
    keyHint: '← → キーでも うごくよ',
    levelName: (lv) => {
      const c = L.SHOOT_LEVELS[lv - 1];
      return `レベル${lv}（おばけ ${c.count}ひき${c.boss ? '＋ボス' : ''}）`;
    },
    howto: [
      ['👆', 'がめんを ゆびで さわると、ようせいが そこへ うごくよ'],
      ['⭐', 'ほしは じどうで とんでいくよ。ボタンは いらないよ'],
      ['👻', 'おばけに ほしを あてて、ぜんぶ やっつけたら クリア'],
      ['👑', 'おおきい おばけは なんかいも あてよう。にげられても また でてくるよ'],
    ],
    start(root, level, session) {
      const cfg = L.SHOOT_LEVELS[level - 1];
      const later = makeLater(session);
      const total = cfg.count + (cfg.boss ? 1 : 0);
      const wave = L.makeShootWave(level - 1);

      const prompt = el('div', 'prompt', Core.t('ゆびで うごかして おばけに ⭐を あてよう'));
      root.appendChild(prompt);
      const field = el('div', 'play-field shoot-field');
      root.appendChild(field);
      const playerEl = el('span', 'sprite shoot-player', '🧚');
      field.appendChild(playerEl);
      Core.setProgress(0, total, session);

      let px = 50;             // ようせいの横位置（論理単位 0〜100）
      let u = 1, HL = 130;     // u=1論理単位のpx / HL=フィールドの論理高さ
      let lastW = 0;
      const bullets = [];      // {el, x, y}
      const enemies = [];      // {el, baseX, x, y, hp, r, zig, phase, speed, boss}
      let spawned = 0, defeated = 0, bossOut = false, finished = false;
      let t = 0, last = 0, fireT = 0;

      const onMove = (e) => {
        const r = field.getBoundingClientRect();
        if (!r.width) return;
        px = Math.max(7, Math.min(93, ((e.clientX - r.left) / r.width) * 100));
      };
      field.addEventListener('pointerdown', onMove);
      field.addEventListener('pointermove', onMove);
      // キーは押しているあいだ動く（動かすのは frame の中）
      Core.bindKeys(session, { ArrowLeft() {}, ArrowRight() {} });

      const place = (o) => {
        o.el.style.transform = `translate(${o.x * u}px, ${o.y * u}px) translate(-50%, -50%)`;
      };
      const addEnemy = (spec, boss) => {
        const e = {
          el: el('span', 'sprite shoot-enemy' + (boss ? ' boss' : spec.hp > 1 ? ' big' : ''), '👻'),
          baseX: spec.x, x: spec.x, y: boss ? 18 : -8, hp: spec.hp,
          r: boss ? 13 : spec.hp > 1 ? 9 : 7,
          zig: spec.zig, phase: spec.phase, speed: spec.speed, boss,
        };
        field.appendChild(e.el);
        enemies.push(e);
      };
      const defeat = (e) => {
        enemies.splice(enemies.indexOf(e), 1);
        e.el.textContent = '✨';
        e.el.classList.add('pop');
        later(() => e.el.remove(), 400);
        defeated++;
        Core.setProgress(defeated, total, session);
        Core.beep([880, 1175], 0.07);
        if (defeated === total) {
          finished = true;
          Core.confetti(12);
          later(() => Core.setCleared(session), 900); // クリア音声と重ならないようpraiseは省く
        } else if (defeated === cfg.count && cfg.boss && !bossOut) {
          bossOut = true;
          prompt.textContent = 'おおきい おばけが きた！ たくさん あてよう';
          Core.speech('おおきい おばけが きたよ');
          addEnemy({ x: 50, hp: cfg.boss, zig: 30, phase: 0, speed: 0 }, true);
        }
      };

      const frame = (ts) => {
        if (session !== Core._session) return; // 「やめる」・クリア後はここで止まる
        const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0; // 復帰直後の大きな飛びを抑える
        last = ts;
        const W = field.clientWidth;
        if (W > 0) {
          if (W !== lastW) { // 大きさが変わったときだけ絵の大きさを合わせ直す（絵の大きさはCSSが --u から決める）
            lastW = W;
            u = W / 100;
            field.style.setProperty('--u', u + 'px');
          }
          HL = field.clientHeight / u;
          t += dt;
          const dir = (Core.keysDown.has('ArrowRight') ? 1 : 0) - (Core.keysDown.has('ArrowLeft') ? 1 : 0);
          if (dir) px = Math.max(7, Math.min(93, px + dir * 75 * dt));

          playerEl.style.transform = `translate(${px * u}px, ${(HL - 10) * u}px) translate(-50%, -50%)`;

          while (spawned < wave.length && wave[spawned].at <= t) addEnemy(wave[spawned++], false);

          if (!finished) {
            fireT += dt;
            if (fireT >= 0.36) {
              fireT = 0;
              const b = { el: el('span', 'sprite shoot-bullet', '⭐'), x: px, y: HL - 16 };
              field.appendChild(b.el);
              bullets.push(b);
            }
          }

          for (const e of enemies) {
            if (e.boss) {
              e.x = 50 + Math.sin(t * 0.9) * e.zig;
            } else {
              e.y += e.speed * dt;
              e.x = e.baseX + Math.sin(t * 1.6 + e.phase) * e.zig;
              if (e.y > HL + 8) e.y = -8; // 下まで行ったら上から出直す（にげられても失敗にしない）
            }
            place(e);
          }

          for (let i = bullets.length - 1; i >= 0; i--) {
            const b = bullets[i];
            b.y -= 95 * dt;
            let used = b.y < -6;
            if (!used) {
              for (const e of enemies) {
                if (L.circleHit(b.x, b.y, e.x, e.y, e.r)) {
                  used = true;
                  e.hp--;
                  if (e.hp <= 0) {
                    defeat(e);
                  } else {
                    replay(e.el, 'hit');
                    Core.beep([660], 0.05);
                    if (e.boss) prompt.textContent = `おおきい おばけ！ あと ${e.hp}かい`;
                  }
                  break;
                }
              }
            }
            if (used) {
              b.el.remove();
              bullets.splice(i, 1);
            } else {
              place(b);
            }
          }
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      Core.speech('ゆびで うごかして おばけに ほしを あててね');
    },
  };

  // ─── F. すごろく ───
  const DICE_PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const SG_ICON = { start: '🏠', goal: '🏰', plus: '🌈', again: '⭐', back: '🍌', rest: '💤' };

  Core.games.sugoroku = {
    title: 'すごろく', icon: '🎲', roomClass: 'room-sugoroku',
    keyHint: 'スペースキーでも ころがるよ',
    levelName: (lv) => {
      const c = L.SUGOROKU_LEVELS[lv - 1];
      return `レベル${lv}（${c.size}マス・${c.dice}まで）`;
    },
    howto: [
      ['🎲', 'さいころを タッチすると ころがるよ'],
      ['👸', 'でた かずだけ、おひめさまが すすむよ。いっしょに かぞえよう'],
      ['🏰', 'おしろまで いけたら クリア。ぴったりで なくても だいじょうぶ'],
      ['🌈', 'にじ＝2つ すすむ　⭐ほし＝もういっかい　🍌バナナ＝2つ もどる　💤＝1かい おやすみ',
        'にじの マスは ふたつ すすむ。ほしの マスは もういっかい。バナナの マスは ふたつ もどる。おひるねの マスは いっかい おやすみ'],
      ['🐻', 'レベル2からは くまさんと かわりばんこ。さきに ゴールされても つづけられるよ'],
    ],
    start(root, level, session) {
      const cfg = L.SUGOROKU_LEVELS[level - 1];
      const later = makeLater(session);
      const board = L.makeSugorokuBoard(level - 1);
      const size = board.length;
      const SG_COLS = size > 20 ? 6 : 5; // 30マスは6列×5段（5列だと さいころが画面の下に切れる）

      const msg = el('div', 'prompt', Core.t('さいころを タッチ！'));
      root.appendChild(msg);
      const grid = el('div', 'sg-board');
      grid.style.gridTemplateColumns = `repeat(${SG_COLS}, 1fr)`;
      root.appendChild(grid);

      // へびのように折り返して並べる（1段目は左→右、2段目は右→左…）
      // seats[i]=i番目のマスの こまを置く場所（Element.slot は標準の文字列プロパティなので、要素には持たせない）
      const seats = board.map((type, i) => {
        const c = el('div', 'sg-cell sg-' + type);
        const row = Math.floor(i / SG_COLS), col = i % SG_COLS;
        c.style.gridRow = String(row + 1);
        c.style.gridColumn = String((row % 2 === 0 ? col : SG_COLS - 1 - col) + 1);
        c.appendChild(el('span', 'sg-mark', SG_ICON[type] || String(i)));
        const seat = el('span', 'sg-slot');
        c.appendChild(seat);
        grid.appendChild(c);
        return seat;
      });

      const me = { el: el('span', 'sg-piece', '👸'), pos: 0, rest: false, done: false };
      const cpu = cfg.cpu ? { el: el('span', 'sg-piece', '🐻'), pos: 0, rest: false, done: false } : null;
      const put = (p) => {
        seats[p.pos].appendChild(p.el);
        replay(p.el, 'hop');
      };
      put(me);
      if (cpu) put(cpu);

      const dice = el('button', 'sg-dice');
      dice.setAttribute('aria-label', 'さいころ');
      const showFace = (n) => {
        dice.innerHTML = '';
        if (!n) { dice.textContent = '🎲'; dice.classList.add('idle'); return; }
        dice.classList.remove('idle');
        for (let i = 0; i < 9; i++) dice.appendChild(el('span', DICE_PIPS[n].includes(i) ? 'pip on' : 'pip'));
      };
      showFace(0);
      dice.disabled = true;
      root.appendChild(dice);

      const say = (text) => { msg.textContent = text; Core.speech(text); };

      // 1マスずつ動かす（stepsが負なら もどる）。端に着いたら残りは捨てる
      function stepMove(p, steps, cb) {
        const dir = steps > 0 ? 1 : -1;
        let left = Math.abs(steps);
        const tick = () => {
          if (left === 0 || (dir > 0 && p.pos === size - 1) || (dir < 0 && p.pos === 0)) return cb();
          p.pos += dir;
          left--;
          put(p);
          Core.beep([dir > 0 ? 587 : 392], 0.08);
          later(tick, 380);
        };
        tick();
      }

      function reachGoal(p) {
        if (p === me) {
          msg.textContent = 'ゴール！';
          Core.sfxGood();
          Core.confetti(12);
          later(() => Core.setCleared(session), 800); // クリア音声と重ならないようpraiseは省く
          return;
        }
        p.done = true;
        say('くまさん ゴール！ あなたも もうすこし');
        later(() => startTurn(me), 1600);
      }

      function nextTurn(p) {
        const next = (p === me && cpu && !cpu.done) ? cpu : me;
        later(() => startTurn(next), 600);
      }

      function startTurn(p) {
        if (p.rest) {
          p.rest = false;
          say(p === me ? 'おやすみちゅう… つぎは すすめるよ' : 'くまさんは おやすみ');
          later(() => nextTurn(p), 1300);
          return;
        }
        if (p === me) {
          dice.disabled = false;
          msg.textContent = Core.t('さいころを タッチ！');
        } else {
          say('くまさんの ばん');
          later(() => roll(p), 1000);
        }
      }

      function roll(p) {
        dice.disabled = true;
        let n = 1, ticks = 0;
        const spin = () => {
          n = L.rollDice(cfg.dice);
          showFace(n);
          if (++ticks < 8) return later(spin, 70);
          msg.textContent = `${n}！`;
          Core.speech(KANA_NUM[n]);
          later(() => afterRoll(p, n), 700);
        };
        spin();
      }

      function afterRoll(p, n) {
        stepMove(p, n, () => {
          if (p.pos === size - 1) return reachGoal(p);
          const land = L.sugorokuLand(board, p.pos);
          if (land.type === 'plus' || land.type === 'back') {
            say(land.type === 'plus' ? `にじの マス！ ${L.SUGOROKU_PLUS}つ すすむよ` : `バナナで つるん！ ${L.SUGOROKU_BACK}つ もどるよ`);
            later(() => stepMove(p, land.pos - p.pos, () => {
              if (p.pos === size - 1) reachGoal(p); else nextTurn(p);
            }), 1300);
            return;
          }
          if (land.again) {
            say('おほしさまの マス！ もういっかい');
            later(() => startTurn(p), 1400);
            return;
          }
          if (land.rest) {
            p.rest = true;
            say('おひるねの マス。1かい おやすみ');
            later(() => nextTurn(p), 1400);
            return;
          }
          nextTurn(p);
        });
      }

      dice.onclick = () => {
        if (dice.disabled) return; // 連打で二重に振らない
        Core.sfxTap();
        roll(me);
      };
      Core.bindKeys(session, { Space(e) { if (!e.repeat) dice.click(); } });

      Core.speech('さいころを タッチしてね');
      startTurn(me);
    },
  };

  // ─── G. つみき おとし ───
  Core.games.drop = {
    title: 'つみき おとし', icon: '🧱', roomClass: 'room-drop',
    keyHint: '← → うごかす　↑ まわす　↓ はやく　スペース おとす',
    levelName: (lv) => `レベル${lv}（${L.DROP_LEVELS[lv - 1].goal}だん そろえる）`,
    howto: [
      ['⬇️', 'つみきが うえから ゆっくり おちてくるよ'],
      ['◀️', '◀ ▶ で みぎ ひだりに うごかせるよ。マスを タッチしても うごくよ',
        'さんかくの ボタンで みぎ ひだりに うごかせるよ。マスを タッチしても うごくよ'],
      ['🔄', '🔄 で つみきの むきを かえられるよ', 'ぐるぐるの ボタンで つみきの むきを かえられるよ'],
      ['⏬', '⏬ で いちばん したまで すとんと おとせるよ', 'したむきの ボタンで いちばん したまで すとんと おとせるよ'],
      ['✨', 'よこ1れつ ぜんぶ うまると きえるよ。きめられた だんだけ けしたら クリア'],
      ['🧹', 'うえまで いっぱいに なっても だいじょうぶ。かたづけて つづけられるよ'],
    ],
    start(root, level, session) {
      const cfg = L.DROP_LEVELS[level - 1];
      const later = makeLater(session);
      let board = L.dropEmptyBoard(cfg.cols, cfg.rows);
      let piece = null, px = 0, py = 0;
      let lines = 0, paused = false, finished = false;
      let spawnedAt = 0; // つみきが出た時刻（出た直後の ⏬ 連打を受け付けないため）
      let flashRows = []; // そろって光らせている段（renderが毎回この状態から描く）

      const msg = el('div', 'prompt', 'つみきを ならべて よこ1れつ そろえよう');
      root.appendChild(msg);
      const grid = el('div', 'drop-board');
      grid.style.gridTemplateColumns = `repeat(${cfg.cols}, 1fr)`;
      grid.style.gridTemplateRows = `repeat(${cfg.rows}, 1fr)`;
      grid.style.aspectRatio = `${cfg.cols} / ${cfg.rows}`;
      root.appendChild(grid);
      const cellEls = [];
      for (let i = 0; i < cfg.cols * cfg.rows; i++) {
        const c = el('div', 'drop-cell');
        grid.appendChild(c);
        cellEls.push(c);
      }
      Core.setProgress(0, cfg.goal, session);

      const render = () => {
        for (let y = 0; y < cfg.rows; y++) {
          for (let x = 0; x < cfg.cols; x++) {
            const c = cellEls[y * cfg.cols + x];
            const color = board[y][x];
            c.style.background = color || '';
            c.classList.toggle('filled', !!color);
            c.classList.toggle('flash', flashRows.includes(y));
          }
        }
        if (piece) {
          for (const [cx, cy] of piece.cells) {
            const c = cellEls[(py + cy) * cfg.cols + (px + cx)];
            c.style.background = piece.color;
            c.classList.add('filled');
          }
        }
      };

      const pieceWidth = () => Math.max(...piece.cells.map((c) => c[0])) + 1;

      function spawn() {
        piece = L.makeDropPiece(level - 1);
        px = Math.floor((cfg.cols - pieceWidth()) / 2);
        py = 0;
        spawnedAt = performance.now();
        if (L.dropCollides(board, piece.cells, px, py)) {
          // うえまで いっぱい: おわりにせず、かたづけて つづける（そろえた段数はそのまま）
          piece = null;
          paused = true;
          msg.textContent = 'いっぱいに なったね。おかたづけ するよ';
          Core.speech('いっぱいに なったね。おかたづけ するよ');
          later(() => {
            board = L.dropEmptyBoard(cfg.cols, cfg.rows);
            paused = false;
            msg.textContent = 'つみきを ならべて よこ1れつ そろえよう';
            spawn();
            render();
          }, 1800);
        }
      }

      function lock() {
        board = L.dropMerge(board, piece.cells, px, py, piece.color);
        piece = null;
        const fullRows = [];
        board.forEach((row, y) => { if (row.every((c) => c !== null)) fullRows.push(y); });
        if (!fullRows.length) {
          Core.beep([330], 0.05);
          spawn();
          return;
        }
        // そろった段を光らせてから消す
        paused = true;
        flashRows = fullRows;
        Core.sfxGood();
        later(() => {
          board = L.dropClearLines(board).board;
          flashRows = [];
          lines += fullRows.length;
          Core.setProgress(Math.min(lines, cfg.goal), cfg.goal, session);
          if (lines >= cfg.goal) {
            finished = true;
            render();
            Core.confetti(12);
            later(() => Core.setCleared(session), 700); // クリア音声と重ならないようpraiseは省く
            return;
          }
          Core.praise();
          paused = false;
          spawn();
          render();
        }, 450);
      }

      const canPlay = () => piece && !paused && !finished;
      const move = (dx) => {
        if (!canPlay() || L.dropCollides(board, piece.cells, px + dx, py)) return false;
        px += dx;
        return true;
      };
      const rotate = () => {
        if (!canPlay()) return;
        const r = L.dropRotate(piece.cells);
        // かべ・つみきに当たるときは横へずらして回す。2マスずらすのは3マスの棒だけ
        // （短いつみきで許すと、埋まった列を飛び越えて回ってしまう）
        const kicks = piece.cells.length === 3 && piece.name === 'trio' ? [0, -1, -2, 1] : [0, -1, 1];
        for (const kick of kicks) {
          if (!L.dropCollides(board, r, px + kick, py)) {
            piece.cells = r;
            px += kick;
            return;
          }
        }
      };
      const hardDrop = () => {
        if (!canPlay() || performance.now() - spawnedAt < 250) return; // 連打で次のつみきまで落とさない
        while (!L.dropCollides(board, piece.cells, px, py + 1)) py++;
        lock();
      };

      // マスをタッチ: つみきの左はしを そのれつへ寄せる（行けるところまで）
      grid.addEventListener('pointerdown', (e) => {
        if (!canPlay()) return;
        const r = grid.getBoundingClientRect();
        if (!r.width) return;
        const col = Math.floor(((e.clientX - r.left) / r.width) * cfg.cols);
        const target = Math.max(0, Math.min(cfg.cols - pieceWidth(), col));
        const dx = target > px ? 1 : -1;
        while (px !== target && move(dx)) { /* 1マスずつ */ }
        Core.sfxTap();
        render();
      });

      const pad = el('div', 'drop-pad');
      const mkBtn = (label, aria, fn) => {
        const b = el('button', 'drop-btn', label);
        b.setAttribute('aria-label', aria);
        b.onclick = () => { Core.sfxTap(); fn(); render(); };
        pad.appendChild(b);
      };
      mkBtn('◀', 'ひだり', () => move(-1));
      mkBtn('🔄', 'まわす', rotate);
      mkBtn('▶', 'みぎ', () => move(1));
      mkBtn('⏬', 'おとす', hardDrop);
      root.appendChild(pad);

      const act = (fn) => { Core.sfxTap(); fn(); render(); };
      Core.bindKeys(session, {
        ArrowLeft() { act(() => move(-1)); },
        ArrowRight() { act(() => move(1)); },
        ArrowDown() { if (canPlay() && !L.dropCollides(board, piece.cells, px, py + 1)) { py++; render(); } },
        ArrowUp(e) { if (!e.repeat) act(rotate); },
        Space(e) { if (!e.repeat) act(hardDrop); },
      });

      const tick = () => {
        if (finished) return;
        if (canPlay()) {
          if (!L.dropCollides(board, piece.cells, px, py + 1)) py++;
          else lock();
          render();
        }
        later(tick, cfg.interval);
      };

      spawn();
      render();
      later(tick, cfg.interval);
      Core.speech('つみきを ならべて よこ いちれつ そろえよう');
    },
  };

  // ─── H. まほう バトル ───
  Core.games.fight = {
    title: 'まほう バトル', icon: '🥊', roomClass: 'room-fight',
    keyHint: '1 まもる　2 こうげき　3 ひっさつ',
    levelName: (lv) => `レベル${lv}（${L.FIGHT_LEVELS[lv - 1].name}と しょうぶ）`,
    howto: [
      ['⭐', '「こうげき」を タッチすると、ほしの まほうが とんでいくよ'],
      ['❗', 'あいてが おおきく なって ❗ が でたら、こうげきが くる あいず',
        'あいてが おおきく なって、あかい びっくりマークが でたら、こうげきが くる あいず'],
      ['🛡️', 'そのときに「まもる」を タッチ。たてで ふせげるよ。たてを だしている あいだは こうげき できないよ'],
      ['🌈', 'こうげきを あてたり ふせいだり すると ●が たまるよ。いっぱいに なったら「ひっさつ」！',
        'こうげきを あてたり ふせいだり すると、まるが たまるよ。いっぱいに なったら、ひっさつ！'],
      ['💚', 'あいての みどりの ゲージを ぜんぶ へらしたら クリア'],
      ['❤️', 'ハートが なくなっても だいじょうぶ。さいしょから もういっかい できるよ'],
    ],
    start(root, level, session) {
      const cfg = L.FIGHT_LEVELS[level - 1];
      const later = makeLater(session);
      const GUARD_MS = cfg.windup + 900; // 予告を見てすぐ押しても、こうげきが届くまで たてが残る長さ
      let pHp = cfg.playerHp, eHp = cfg.enemyHp, gauge = 0;
      let guardUntil = 0, atkReadyAt = 0, eGuardUntil = 0;
      let ended = false;
      let round = 0; // やり直しのたびに増やし、前のラウンドの遅延処理（こうげき・たて）を無効にする

      const msg = el('div', 'prompt', `${cfg.name}と まほうで しょうぶ！`);
      root.appendChild(msg);

      const arena = el('div', 'play-field fight-field');
      root.appendChild(arena);
      const hpRow = el('div', 'ft-hp-row');
      const pHearts = el('div', 'ft-hearts');
      const eBar = el('div', 'ft-bar');
      const eBarIn = el('div', 'ft-bar-in');
      eBar.appendChild(eBarIn);
      hpRow.appendChild(pHearts);
      hpRow.appendChild(eBar);
      arena.appendChild(hpRow);

      const playerEl = el('span', 'ft-char ft-player', '👸');
      const enemyEl = el('span', 'ft-char ft-enemy', cfg.enemy);
      const pShield = el('span', 'ft-shield ft-shield-p', '🛡️');
      const eShield = el('span', 'ft-shield ft-shield-e', '🛡️');
      const warn = el('span', 'ft-warn', '❗');
      pShield.hidden = true; eShield.hidden = true; warn.hidden = true;
      [playerEl, enemyEl, pShield, eShield, warn].forEach((n) => arena.appendChild(n));

      const pad = el('div', 'ft-pad');
      const guardBtn = el('button', 'ft-btn ft-guard');
      guardBtn.innerHTML = '<span class="ft-ico">🛡️</span>まもる';
      const atkBtn = el('button', 'ft-btn ft-atk');
      atkBtn.innerHTML = '<span class="ft-ico">⭐</span>こうげき';
      const spBtn = el('button', 'ft-btn ft-sp');
      pad.appendChild(guardBtn); pad.appendChild(atkBtn); pad.appendChild(spBtn);
      root.appendChild(pad);

      const renderHp = () => {
        pHearts.textContent = '❤️'.repeat(pHp) + '🤍'.repeat(cfg.playerHp - pHp);
        eBarIn.style.width = (eHp / cfg.enemyHp) * 100 + '%';
      };
      const renderGauge = () => {
        const full = gauge >= cfg.gauge;
        spBtn.innerHTML = `<span class="ft-ico">🌈</span>ひっさつ<span class="ft-gauge">${'●'.repeat(gauge)}${'○'.repeat(cfg.gauge - gauge)}</span>`;
        spBtn.classList.toggle('ready', full);
        if (!full && document.activeElement === spBtn) spBtn.blur(); // 選択が残ると、次のキー操作が届かなくなるブラウザがある
        spBtn.disabled = !full;
      };
      const addGauge = () => {
        if (gauge >= cfg.gauge) return;
        gauge++;
        renderGauge();
        if (gauge === cfg.gauge) Core.speech('ひっさつ つかえるよ！');
      };

      // まほうの たまを とばす。届いたら onArrive
      const shot = (fromLeft, emoji, ms, onArrive) => {
        const s = el('span', 'ft-shot', emoji);
        s.style.left = fromLeft ? '26%' : '74%';
        s.style.transitionDuration = ms + 'ms';
        arena.appendChild(s);
        void s.offsetWidth;
        s.style.left = fromLeft ? '74%' : '26%';
        later(() => { s.remove(); onArrive(); }, ms);
      };

      const hideGuard = () => { pShield.hidden = true; guardBtn.classList.remove('on'); atkBtn.classList.remove('dim'); };

      function scheduleEnemy() {
        const r = round;
        later(() => { if (r === round && !ended) windup(r); }, cfg.interval * (0.75 + Math.random() * 0.5));
      }

      function windup(r) {
        enemyEl.classList.add('windup');
        warn.hidden = false;
        Core.beep([330, 392], 0.1);
        msg.textContent = Core.t('くるよ！「まもる」を タッチ');
        later(() => {
          if (r !== round || ended) return;
          enemyEl.classList.remove('windup');
          warn.hidden = true;
          shot(false, '🌀', 380, () => {
            if (r !== round || ended) return;
            const res = L.fightResolve(pHp, 1, performance.now() < guardUntil);
            if (res.blocked) {
              Core.beep([784, 988], 0.07);
              msg.textContent = 'ナイス ガード！';
              replay(pShield, 'hit');
              addGauge();
            } else {
              pHp = res.hp;
              replay(playerEl, 'shake');
              Core.beep([196], 0.15);
              renderHp();
              if (pHp <= 0) return knockedOut();
              msg.textContent = 'いたた… つぎは まもろう';
            }
            if (Math.random() < cfg.guardProb) {
              // あいての たて: 出ているあいだは ふつうの こうげきが効かない（ひっさつは効く）
              eGuardUntil = performance.now() + 1500;
              eShield.hidden = false;
              later(() => { if (r === round) eShield.hidden = true; }, 1500);
            }
            scheduleEnemy();
          });
        }, cfg.windup);
      }

      function win() {
        ended = true;
        round++;
        enemyEl.classList.remove('windup');
        warn.hidden = true; eShield.hidden = true;
        hideGuard();
        enemyEl.textContent = '😵';
        msg.textContent = `${cfg.name}「まいった〜！」`;
        Core.sfxGood();
        Core.confetti(12);
        later(() => Core.setCleared(session), 1000); // クリア音声と重ならないようpraiseは省く
      }

      // ハートが なくなった: おわりにせず、さいしょから もういっかい
      function knockedOut() {
        ended = true;
        round++;
        const r = round;
        msg.textContent = 'だいじょうぶ！ もういっかい がんばろう';
        Core.speech('だいじょうぶ！ もういっかい がんばろう');
        later(() => {
          if (r !== round) return;
          pHp = cfg.playerHp; eHp = cfg.enemyHp; gauge = 0;
          guardUntil = atkReadyAt = eGuardUntil = 0;
          eShield.hidden = true; warn.hidden = true;
          enemyEl.classList.remove('windup');
          hideGuard();
          renderHp(); renderGauge();
          msg.textContent = `${cfg.name}と まほうで しょうぶ！`;
          ended = false;
          scheduleEnemy();
        }, 2000);
      }

      const hitEnemy = (dmg, pierce, r) => {
        if (r !== round || ended) return;
        const res = L.fightResolve(eHp, dmg, performance.now() < eGuardUntil, pierce);
        if (res.blocked) {
          Core.beep([262], 0.08);
          replay(eShield, 'hit');
          msg.textContent = 'たてで ふせがれた！ きえるまで まとう';
          return;
        }
        eHp = res.hp;
        replay(enemyEl, 'shake');
        Core.beep([880], 0.06);
        renderHp();
        if (eHp <= 0) return win();
        if (!pierce) addGauge();
      };

      atkBtn.onclick = () => {
        const now = performance.now();
        if (ended || now < atkReadyAt || now < guardUntil) return; // 連打は0.5秒に1回・たて中は撃てない
        atkReadyAt = now + 500;
        Core.sfxTap();
        const r = round;
        shot(true, '⭐', 340, () => hitEnemy(1, false, r));
      };

      spBtn.onclick = () => {
        if (ended || gauge < cfg.gauge) return;
        gauge = 0;
        renderGauge();
        Core.sfxFanfare();
        const r = round;
        shot(true, '🌈', 460, () => {
          if (r !== round || ended) return;
          Core.confetti(8);
          hitEnemy(L.FIGHT_SPECIAL_DMG, true, r);
        });
      };

      guardBtn.onclick = () => {
        const now = performance.now();
        if (ended) return;
        // たて中に押したら延長する。休み時間は設けない（設けると、予告より少し前に押した子が
        // 予告を見て押し直しても間に合わず、必ず当たってしまう）。たて中は こうげき できないので強すぎない
        guardUntil = now + GUARD_MS;
        Core.sfxTap();
        pShield.hidden = false;
        guardBtn.classList.add('on');
        atkBtn.classList.add('dim');
        const r = round;
        later(() => { if (r === round && performance.now() >= guardUntil) hideGuard(); }, GUARD_MS + 20);
      };

      const press = (btn) => (e) => { if (!e.repeat) btn.click(); };
      Core.bindKeys(session, {
        Digit1: press(guardBtn), Numpad1: press(guardBtn),
        Digit2: press(atkBtn), Numpad2: press(atkBtn),
        Digit3: press(spBtn), Numpad3: press(spBtn),
      });

      renderHp();
      renderGauge();
      scheduleEnemy();
      Core.speech(`${cfg.name}と まほうで しょうぶ！`);
    },
  };
})();
