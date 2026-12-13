import { $, escape, get, icon, safeLink } from './base.js';
import { showMaps } from './viewer.js';
import { createArchiveIndex, loadArchive } from './archive-index.js';
import { overview } from './disaster-analysis.js';

let findEvents;
export async function showDisasters(env, id) {
  const { main, ctx, params, catalog, byId, views } = env;
  const data = await loadArchive();
  if (!ctx.active) return;
  const listing = '#/cases';
  const filters = new URLSearchParams(params);
  filters.delete('time');
  filters.delete('section');
  filters.delete('evidence');
  const filterSuffix = filters.size ? '?' + filters : '';
  if (id) {
    const event = data.events.find((e) => e.id === id || e.chapters?.includes(id));
    if (!event) {
      if (!['beijing-snow', 'bohai22', 'terrain', 'belts'].includes(id))
        throw Error('没有找到这起灾害事件');
      history.replaceState(null, '', listing + filterSuffix);
      $('#breadcrumb').innerHTML =
        '<a class="cn-back" href="#/home" aria-label="返回首页">' +
        icon('left', 18) +
        '</a><h1>重大灾害分析</h1>';
      return showDisasters(env);
    }
    const year = data.years[event.year];
    const source = event.source || year.source;
    const detailLink = event.page ? source.split('#')[0] + '#page=' + event.page : source;
    $('#breadcrumb h1').textContent = event.title;
    const returnLink = $('#breadcrumb a');
    if (params.get('from') === 'weather') {
      returnLink.href = '#/weather';
      returnLink.title = '返回本地预报';
      returnLink.setAttribute('aria-label', returnLink.title);
    } else returnLink.href = listing + filterSuffix;
    const base = listing + '/' + event.id;
    const selected = event.chapters?.includes(id) ? id : params.get('section');
    const chapter = event.chapters?.includes(selected) && catalog.find((c) => c.id === selected);
    const link = (section, time) => {
      const q = new URLSearchParams(filters);
      if (section) q.set('section', section);
      if (time) q.set('time', time);
      return base + (q.size ? '?' + q : '');
    };
    const target = new URL(link(chapter?.id, params.get('time')).slice(1), location.origin);
    if (params.has('evidence')) target.searchParams.set('evidence', params.get('evidence'));
    history.replaceState(null, '', '#' + target.pathname + target.search);
    main.innerHTML = '<p class="loading" role="status">读取过程天气图…</p>';
    let analysis;
    if (chapter) analysis = { ...chapter };
    else {
      const bundle = await get('/assets/cases/disasters/' + event.id + '.json.gz', ctx.signal);
      if (!ctx.active) return;
      analysis = overview(event, bundle, byId.get(event.map.place), detailLink);
    }
    analysis.layers = [
      ...new Set([
        ...analysis.layers,
        'heightWide500',
        ...(analysis.atlas
          ? [
              'div850',
              'specific850',
              'specific700',
              'specific500',
              'flux850',
              'flux700',
              'flux500',
              'vort850',
              'vort700',
              'vort500',
            ]
          : []),
      ]),
    ];
    analysis.event = event;
    analysis.report = detailLink;
    analysis.reportName = event.sourceTitle || year.label;
    if (event.chapters?.length) {
      analysis.sections = [
        { label: '过程全景', href: link(null), active: !chapter },
        ...event.chapters.map((key) => ({
          label: catalog.find((c) => c.id === key).title,
          href: link(key),
          active: key === chapter?.id,
        })),
      ];
    }
    return showMaps(env, analysis);
  }
  main.classList.add('archive-page');
  findEvents ||= createArchiveIndex(data.events, byId, catalog);
  const yearIds = Object.keys(data.years)
    .map(Number)
    .sort((a, b) => b - a);
  const kinds = [...new Set(data.events.map((e) => e.kind))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN')
  );
  main.innerHTML = `<div class="archive-filter"><div class="search-input">${icon('search', 17)}<input id="event-search" type="search" placeholder="搜地区、事件或年份" aria-label="搜索重大灾害"></div><select aria-label="年份" id="event-year"><option value="">全部年份</option>${yearIds.map((y) => `<option>${y}</option>`).join('')}</select><select aria-label="灾种" id="event-kind"><option value="">全部灾种</option>${kinds.map((v) => `<option>${escape(v)}</option>`).join('')}</select><button id="event-topics" class="btn" aria-pressed="false">${icon('book', 16)}含专题</button><button class="textlink" id="event-reset">清除筛选</button></div><div class="archive-summary"><span id="event-count" aria-live="polite"></span><details><summary>收录范围</summary><p>${escape(data.scope)}</p></details></div><div id="event-list"></div>`;
  const search = $('#event-search'),
    year = $('#event-year'),
    kind = $('#event-kind'),
    list = $('#event-list');
  const topics = $('#event-topics'),
    reset = $('#event-reset');
  topics.setAttribute('aria-pressed', String(params.get('topics') === '1'));
  search.value = params.get('q') || '';
  year.value = yearIds.includes(Number(params.get('year'))) ? params.get('year') : '';
  kind.value = kinds.includes(params.get('kind')) ? params.get('kind') : '';
  function filter() {
    const special = topics.getAttribute('aria-pressed') === 'true';
    const query = new URLSearchParams();
    if (search.value.trim()) query.set('q', search.value.trim());
    if (special) query.set('topics', '1');
    if (year.value) query.set('year', year.value);
    if (kind.value) query.set('kind', kind.value);
    const ending = query.size ? '?' + query.toString() : '';
    history.replaceState(null, '', listing + ending);
    views.filter = ending;
    reset.disabled = !ending;
    const { count, groups } = findEvents({
      query: search.value,
      year: year.value,
      kind: kind.value,
      topics: special,
    });
    $('#event-count').textContent = count + ' 起灾害事件';
    const sections = [];
    for (const y of yearIds) {
      const group = groups.get(y);
      if (!group?.length) continue;
      const record = data.years[y];
      const source = record.chapterPage ? record.source + '#page=' + record.chapterPage : record.source;
      sections.push(
        `<section class="event-year panel"><div class="section-top"><h2>${y} 年</h2>${safeLink(source, record.label)}</div>${group.map((e) => `<a class="event-row" data-event="${escape(e.id)}" href="${listing}/${escape(e.id)}${escape(ending)}"><span class="event-kind">${escape(e.kind)}</span><b>${escape(e.title)}${e.chapters?.length ? '<i>专题</i>' : ''}</b><time title="回放范围">${e.map.from.slice(5).replace('-', '/')} — ${e.map.to.slice(5).replace('-', '/')}</time>${icon('right', 14)}</a>`).join('')}</section>`
      );
    }
    list.innerHTML =
      sections.join('') || '<p class="loading">没有匹配的事件，可更换关键词或筛选条件。</p>';
  }
  function update() {
    main.scrollTop = 0;
    filter();
  }
  function clear() {
    search.value = year.value = kind.value = '';
    topics.setAttribute('aria-pressed', 'false');
    update();
    search.focus();
  }
  search.oninput = (e) => {
    if (!e.isComposing) update();
  };
  search.oncompositionend = update;
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing && list.querySelectorAll('a.event-row').length === 1) {
      e.preventDefault();
      $('a.event-row', list).click();
    }
  };
  topics.onclick = () => {
    topics.setAttribute('aria-pressed', String(topics.getAttribute('aria-pressed') !== 'true'));
    update();
  };
  reset.onclick = clear;
  year.onchange = kind.onchange = update;
  filter();
  if (views.archivePosition?.filter === views.filter) {
    main.scrollTop = views.archivePosition.offset;
    const previous = [...list.querySelectorAll('[data-event]')].find(
      (a) => a.dataset.event === views.archivePosition.active
    );
    previous?.focus({ preventScroll: true });
  }
  ctx.onClose(() => {
    views.archivePosition = {
      filter: views.filter,
      offset: main.scrollTop,
      active: document.activeElement?.dataset.event,
    };
  });
}
