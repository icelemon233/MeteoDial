import { $, icon, escape, openDialog, closeButton, requestJson } from './base.js';

async function localPosition() {
  if (window.guanxiang?.locate) return window.guanxiang.locate();
  if (!navigator.geolocation) return { status: 'unavailable' };
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      (error) => resolve({ status: error.code === 1 ? 'denied' : 'unavailable' }),
      { timeout: 15000, maximumAge: 300000 }
    );
  });
}
export function searchDialog({ places, byId, recent, place, selectPlace }) {
  openDialog(
    `<div class="modal-head"><h2>选择地点</h2>${closeButton()}</div><div class="place-controls"><div class="search-input">${icon('search', 19)}<input id="place-query" role="combobox" aria-expanded="true" aria-controls="results" aria-autocomplete="list" autocomplete="off" aria-label="搜索城市、区县或拼音" placeholder="输入城市、区县或拼音"></div><button class="btn" id="locate">${icon('pin', 16)}使用我的位置</button></div><p id="location-status" role="status" class="muted"></p><div class="results" id="results" role="listbox" aria-label="地点结果"></div>`,
    (d) => {
      const q = $('#place-query', d),
        res = $('#results');
      const locate = $('#locate', d),
        status = $('#location-status', d);
      let attempt = 0;
      locate.onclick = async () => {
        const seq = ++attempt;
        locate.disabled = true;
        status.textContent = '正在获取位置…';
        try {
          const position = await localPosition();
          if (seq !== attempt || !d.open || !locate.isConnected) return;
          if (position.status === 'denied')
            throw Error('位置权限已关闭，可在系统或浏览器设置中开启，也可搜索地点。');
          if (position.status || !Number.isFinite(position.lat) || !Number.isFinite(position.lon))
            throw Error('暂时无法定位，请重试或搜索地点。');
          const match = await requestJson('/local/nearest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lat: position.lat, lon: position.lon }),
          });
          if (seq === attempt && d.open && locate.isConnected) {
            d.close();
            selectPlace(match.place, match);
          }
        } catch (err) {
          if (seq === attempt && d.open && locate.isConnected)
            status.textContent = err.message || '暂时无法定位，可搜索地点。';
        } finally {
          if (seq === attempt) locate.disabled = false;
        }
      };
      let list = [],
        selected = 0;
      function update() {
        const term = q.value.trim().replace(/\s/g, '').toLowerCase();
        list = term
          ? places
              .map((p) => {
                const name = p[1],
                  short = name.replace(/(自治县|自治旗|特别行政区|新区|区|市|县|旗)$/, '');
                const score =
                  name === term || short === term
                    ? 100
                    : p[6] === term
                      ? 95
                      : name.startsWith(term)
                        ? 90
                        : p[6].startsWith(term)
                          ? 74
                          : p[3] === term
                            ? 70
                            : (p[2] + p[3] + name + (p[8] || '')).toLowerCase().includes(term)
                              ? 50
                              : 0;
                return [score, p];
              })
              .filter((a) => a[0])
              .sort((a, b) => b[0] - a[0] || a[1][7] - b[1][7])
              .slice(0, 65)
              .map((a) => a[1])
          : [
              ...new Set([
                place[0],
                ...recent,
                '110101',
                '310115',
                '440106',
                '510104',
                '320102',
                '420106',
                '650102',
              ]),
            ]
              .map((id) => byId.get(id))
              .filter(Boolean);
        selected = 0;
        res.scrollTop = 0;
        paint();
      }
      function paint() {
        res.innerHTML = list.length
          ? list
              .map(
                (p, i) =>
                  `<button role="option" id="place-option-${i}" aria-selected="${i === selected}" data-i="${i}">${icon('pin', 16)}<b>${escape(p[1])}</b><span>${escape(p[2] + ' · ' + p[3])}</span></button>`
              )
              .join('')
          : '<p class="muted search-empty">没有找到该地点，请试试上级城市或名称中的几个字。</p>';
        if (list.length) q.setAttribute('aria-activedescendant', 'place-option-' + selected);
        else q.removeAttribute('aria-activedescendant');
      }
      function choose(i) {
        if (!list[i]) return;
        d.close();
        selectPlace(list[i][0]);
      }
      q.oninput = () => {
        attempt++;
        locate.disabled = false;
        status.textContent = '';
        update();
      };
      q.onkeydown = (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          selected = Math.max(
            0,
            Math.min(list.length - 1, selected + (e.key === 'ArrowDown' ? 1 : -1))
          );
          $('[aria-selected="true"]', res)?.setAttribute('aria-selected', 'false');
          if (list[selected]) {
            res.children[selected].setAttribute('aria-selected', 'true');
            q.setAttribute('aria-activedescendant', 'place-option-' + selected);
          }
          res.children[selected]?.scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') {
          e.preventDefault();
          choose(selected);
        }
      };
      res.onclick = (e) => {
        const el = e.target.closest('[data-i]');
        if (el) choose(Number(el.dataset.i));
      };
      update();
      q.focus();
    }
  );
}
