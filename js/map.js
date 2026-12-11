/** 岛屿地图渲染 */
(function (global) {
  function renderMap(state, root, onSelect) {
    if (!root) return;
    const chapters = global.QuestData.CHAPTERS;
    const P = global.QuestProgress;

    const done = new Set(state.done || []);
    root.innerHTML = `
      <div class="panel-head">
        <h2>六个章节，依次解锁</h2>
        <p class="panel-sub">点开一章查看任务清单。勾选 = 线下这步真的做完了；完成本章所有「必做」任务，即可解锁下一章。</p>
      </div>
      <div class="map-scroll" role="group" aria-label="学习章节">
        ${chapters
          .map((ch, i) => {
            const tasks = global.QuestData.getQuestsByChapter(ch.id);
            const progress = tasks.filter(q => done.has(q.id)).length + ' / ' + tasks.length + ' 项完成';
            const st = P.chapterStatus(ch.id, state);
            const lockHint =
              st === 'locked'
                ? '需先完成上一章'
                : st === 'cleared'
                  ? '已通关'
                  : '可出击';
            return `
            <button type="button" class="island island-${st}"
              data-chapter="${ch.id}" data-status="${st}"
              aria-label="${ch.name}，${lockHint}，${progress}">
              <span class="island-lock" aria-hidden="true">${
                global.QuestNav ? global.QuestNav.icon(st === 'locked' ? 'lock' : st === 'cleared' ? 'trophy' : 'target') : ''
              }</span>
              <span class="island-emoji" aria-hidden="true">${global.QuestNav ? global.QuestNav.icon(ch.icon) : ch.emoji}</span><span class="island-step">第 ${i + 1} 章</span>
              <span class="island-name">${ch.name}</span><span class="island-nick">${ch.nick || ''}</span>
              <span class="island-status-text">${
                st === 'locked' ? '锁定' : st === 'cleared' ? '已通关' : '进行中'
              }</span><small class="island-progress">${progress}</small>
            </button>`;
          })
          .join('')}
      </div>
      <p class="map-tip" id="map-tip" role="status"></p>`;

    root.querySelectorAll('.island').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-chapter');
        const st = btn.getAttribute('data-status');
        const tip = root.querySelector('#map-tip');
        if (st === 'locked') {
          const ch = global.QuestData.getChapter(id);
          const prev = chapters.find((c) => c.next === id);
          tip.textContent = `「${ch.name}」未解锁。请先完成「${
            prev ? prev.name : '上一岛'
          }」的全部必做任务。`;
          return;
        }
        tip.textContent = '';
        if (onSelect) onSelect(id);
      });
    });
  }

  global.QuestMap = { renderMap };
})(typeof window !== 'undefined' ? window : globalThis);
