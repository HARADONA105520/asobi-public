'use strict';
/* 4ゲームのUI実装。Core（core.js）とAsobiLogic（logic.js）に依存 */
(() => {
  const L = window.AsobiLogic;

  // ─── A. えあわせ ───
  Core.games.memory = {
    title: 'えあわせ', icon: '👸', roomClass: 'room-memory',
    howto: [
      ['🃏', 'カードを タッチすると めくれるよ'],
      ['👀', '2まい めくって、おなじ えなら そろったよ'],
      ['🔁', 'ちがったら もとに もどるよ。ばしょを おぼえて おこう'],
      ['⭐', 'ぜんぶ そろえたら クリア'],
    ],
    levelName: (lv) => `レベル${lv}（${L.MEMORY_LEVELS[lv - 1].pairs * 2}まい）`,
    start(root, level, session) {
      const pairs = L.MEMORY_LEVELS[level - 1].pairs;
      const board = L.makeMemoryBoard(L.MEMORY_POOL, pairs);
      let opened = [];   // 現在めくっている {card, face} の配列(最大2)
      let matched = 0;
      let lock = false;

      const prompt = document.createElement('div');
      prompt.className = 'prompt';
      prompt.textContent = 'おなじ えを みつけてね';
      root.appendChild(prompt);

      const grid = document.createElement('div');
      grid.className = 'mem-grid';
      // 4枚=2列 / 6枚=3列 / 8枚=4列
      grid.style.gridTemplateColumns = `repeat(${board.length / 2}, auto)`;
      root.appendChild(grid);
      Core.setProgress(0, pairs, session);

      board.forEach((face) => {
        const card = document.createElement('button');
        card.className = 'mem-card';
        card.textContent = '？'; // 伏せ状態。絵柄はJSで切替(CSSのcolor:transparentはiOSで絵文字に効かない)
        card.onclick = () => {
          if (lock || card.classList.contains('open') || card.classList.contains('done')) return;
          Core.sfxTap();
          card.textContent = face;
          card.classList.add('open');
          opened.push({ card, face });
          if (opened.length === 2) {
            lock = true;
            const [a, b] = opened;
            if (a.face === b.face) {
              setTimeout(() => {
                if (session !== Core._session) return; // 「やめる」後にホーム画面で音が鳴るのを防ぐ
                a.card.classList.replace('open', 'done');
                b.card.classList.replace('open', 'done');
                matched++;
                Core.setProgress(matched, pairs, session);
                Core.sfxGood();
                if (matched === pairs) {
                  setTimeout(() => Core.setCleared(session), 700); // クリア音声と重ならないようpraiseは省く
                } else {
                  Core.praise();
                }
                opened = []; lock = false;
              }, 500);
            } else {
              setTimeout(() => { // 1秒見せてから伏せる（3歳の認知速度）
                a.card.textContent = '？';
                b.card.textContent = '？';
                a.card.classList.remove('open');
                b.card.classList.remove('open');
                opened = []; lock = false;
              }, 1000);
            }
          }
        };
        grid.appendChild(card);
      });
      Core.speech('おなじ えを みつけてね');
    },
  };

  // ─── D. おなじのど〜れ？ ───
  Core.games.find = {
    title: 'おなじの ど〜れ？', icon: '🔍', roomClass: 'room-find',
    howto: [
      ['🖼️', 'うえの きいろい わくが おてほんだよ'],
      ['👆', 'したから、おてほんと おなじ こを さがして タッチ'],
      ['⭐', '5かい あてたら クリア。まちがえても もういちど えらべるよ'],
    ],
    levelName: (lv) => `レベル${lv}（${L.FIND_LEVELS[lv - 1].choices}つから えらぶ）`,
    start(root, level, session) {
      const TOTAL = 5;
      let done = 0;
      const play = () => {
        if (session !== Core._session) return; // 「やめる」後の古いタイマーがDOMを書き換えるのを防ぐ
        root.innerHTML = '';
        Core.setProgress(done, TOTAL, session);
        const round = L.makeFindRound(level - 1);

        const prompt = document.createElement('div');
        prompt.className = 'prompt';
        prompt.textContent = 'おてほんと おなじこは ど〜れ？';
        root.appendChild(prompt);

        const target = document.createElement('div');
        target.className = 'target-box';
        target.textContent = round.target.emoji;
        root.appendChild(target);

        const row = document.createElement('div');
        row.className = 'choice-row';
        round.choices.forEach((c) => {
          const btn = document.createElement('button');
          btn.className = 'choice-btn';
          btn.textContent = c.emoji;
          btn.onclick = () => {
            if (c.id === round.target.id) {
              row.querySelectorAll('button').forEach((b) => { b.disabled = true; }); // 連打の二重カウント防止
              Core.sfxGood(); Core.confetti(10);
              done++;
              if (done === TOTAL) {
                setTimeout(() => Core.setCleared(session), 700); // クリア音声と重ならないようpraiseは省く
              } else {
                Core.praise();
                setTimeout(play, 900);
              }
            } else {
              Core.sfxTap();
              btn.disabled = true; // 間違いは静かに無効化（❌は出さない）
              Core.speech('もういちど さがしてみよう');
            }
          };
          row.appendChild(btn);
        });
        root.appendChild(row);
      };
      play();
      Core.speech('おてほんと おなじこを さがしてね');
    },
  };

  // 図形SVG生成（circle/triangle/square × 任意色）
  function shapeSvg(shape, color, size = 56) {
    const s = size;
    let inner;
    if (shape === 'circle') inner = `<circle cx="${s / 2}" cy="${s / 2}" r="${s * 0.42}" fill="${color}"/>`;
    else if (shape === 'triangle') inner = `<polygon points="${s / 2},${s * 0.08} ${s * 0.92},${s * 0.9} ${s * 0.08},${s * 0.9}" fill="${color}"/>`;
    else inner = `<rect x="${s * 0.12}" y="${s * 0.12}" width="${s * 0.76}" height="${s * 0.76}" rx="6" fill="${color}"/>`;
    return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">${inner}</svg>`;
  }

  // ─── B. おかたづけ ───
  Core.games.sort = {
    title: 'おかたづけ', icon: '🎨', roomClass: 'room-sort',
    howto: [
      ['👆', 'さきに、かたづける ものを タッチして えらぶよ'],
      ['🚪', 'つぎに、おなじ いろや かたちの おへやを タッチ'],
      ['💡', 'ちがう おへやの ときは、あっている おへやが ひかるよ'],
      ['⭐', 'ぜんぶ かたづけたら クリア'],
    ],
    levelName: (lv) => ['レベル1（いろ 2べや）', 'レベル2（いろ 3べや）', 'レベル3（かたち）', 'レベル4（いろ×かたち）'][lv - 1],
    start(root, level, session) {
      const round = L.makeSortRound(level - 1);
      let remaining = round.items.slice();
      let selected = null; // 選択中のitem要素
      const total = round.items.length;

      Core.setProgress(0, total, session);
      const prompt = document.createElement('div');
      prompt.className = 'prompt';
      prompt.textContent = Core.t('ものを タッチ → おへやを タッチ！');
      root.appendChild(prompt);

      const itemsRow = document.createElement('div');
      itemsRow.className = 'choice-row';
      root.appendChild(itemsRow);

      const roomsRow = document.createElement('div');
      roomsRow.className = 'sort-rooms';
      root.appendChild(roomsRow);

      const roomEls = {};
      round.rooms.forEach((r) => {
        const btn = document.createElement('button');
        btn.className = 'sort-room';
        btn.style.background = r.color ? r.color + '33' : '#f0ead8'; // 33=薄い色
        btn.innerHTML = `<span class="got"></span>${r.shape ? shapeSvg(r.shape, r.color || '#9a8a7a', 26) : ''} ${r.label}`;
        btn.onclick = () => {
          if (!selected) { Core.speech('さきに ものを えらんでね'); return; }
          if (selected.item.roomKey === r.key) {
            Core.sfxGood();
            btn.querySelector('.got').innerHTML += shapeSvg(selected.item.shape, selected.item.color, 20);
            selected.el.remove();
            remaining = remaining.filter((x) => x !== selected.item);
            selected = null;
            Core.setProgress(total - remaining.length, total, session);
            if (!remaining.length) {
              setTimeout(() => Core.setCleared(session), 700); // クリア音声と重ならないようpraiseは省く
            } else {
              Core.praise();
            }
          } else {
            // ❌を出さず正しい部屋を光らせて誘導
            const correct = roomEls[selected.item.roomKey];
            correct.classList.add('glow');
            Core.speech('こっちの おへやかな？');
            setTimeout(() => correct.classList.remove('glow'), 2000);
          }
        };
        roomEls[r.key] = btn;
        roomsRow.appendChild(btn);
      });

      round.items.forEach((item) => {
        const el = document.createElement('button');
        el.className = 'choice-btn';
        el.innerHTML = shapeSvg(item.shape, item.color);
        el.onclick = () => {
          Core.sfxTap();
          itemsRow.querySelectorAll('.choice-btn').forEach((b) => b.classList.remove('selected'));
          el.classList.add('selected');
          selected = { item, el };
        };
        itemsRow.appendChild(el);
      });

      Core.speech('おかたづけ しよう！');
    },
  };

  // ─── C. かずのケーキやさん ───
  const KANA_NUM = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう', 'じゅう'];
  Core.games.cake = {
    title: 'かずの ケーキやさん', icon: '🧁', roomClass: 'room-cake',
    howto: [
      ['🗣️', 'おきゃくさんが「いくつ のせてね」と おねがい するよ'],
      ['🍓', 'くだものの ボタンを タッチすると 1こ のるよ。かぞえながら のせよう'],
      ['➖', 'のせすぎたら「−」で へらせるよ', 'のせすぎたら、ひくの ボタンで へらせるよ'],
      ['✅', 'かずが あったら「できた！」を タッチ。5かいで クリア'],
    ],
    levelName: (lv) => `レベル${lv}（1〜${L.CAKE_LEVELS[lv - 1].max}こ）`,
    start(root, level, session) {
      const TOTAL = 5;
      let done = 0;
      const play = () => {
        if (session !== Core._session) return; // 「やめる」後の古いタイマーがDOMを書き換えるのを防ぐ
        root.innerHTML = '';
        Core.setProgress(done, TOTAL, session);
        const order = L.makeCakeOrder(level - 1);
        let placed = 0;

        const stage = document.createElement('div');
        stage.className = 'cake-stage';
        stage.innerHTML = `
          <div class="prompt">${order.customer}「${order.topping}を <b>${order.count}こ</b> のせてね！」</div>
          <div class="cake-topping" id="cake-top"></div>
          <div class="cake-plate">🎂</div>
          <div class="cake-actions">
            <button class="cake-sub" id="cake-sub" aria-label="へらす">−</button>
            <button class="cake-add" id="cake-add">${order.topping}</button>
            <button class="cake-ok" id="cake-ok">できた！</button>
          </div>`;
        root.appendChild(stage);
        const top = stage.querySelector('#cake-top');

        stage.querySelector('#cake-add').onclick = () => {
          if (placed >= 12) return; // 連打でトッピングが際限なく伸びるのを防ぐ(最大注文10+余裕)
          placed++;
          top.textContent = order.topping.repeat(placed);
          Core.sfxTap();
          Core.speech(KANA_NUM[Math.min(placed, 10)] || String(placed));
        };
        stage.querySelector('#cake-sub').onclick = () => {
          if (!placed) return;
          placed--;
          top.textContent = order.topping.repeat(placed);
          Core.sfxTap();
        };
        stage.querySelector('#cake-ok').onclick = () => {
          const j = L.judgeCake(placed, order.count);
          if (j === 'exact') {
            stage.querySelectorAll('button').forEach((b) => { b.disabled = true; }); // 連打の二重カウント防止
            Core.sfxGood(); Core.confetti(10);
            done++;
            if (done === TOTAL) {
              setTimeout(() => Core.setCleared(session), 800); // クリア音声と重ならないようpraiseは省く
            } else {
              Core.praise();
              setTimeout(play, 1000);
            }
          } else if (j === 'less') {
            Core.speech('もうすこし のせてみよう');
          } else {
            Core.speech('おおいかな？ すこし へらしてみよう'); // お客さんが首をかしげるイメージ
          }
        };
      };
      play();
      Core.speech('いらっしゃいませ！');
    },
  };

  Core.renderHome();
})();
