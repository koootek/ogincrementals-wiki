// Site search powered by Pagefind (https://pagefind.app).
// The index is built into ./pagefind/ by `npm run build:search`.
(() => {
    const root = new URL('./', document.currentScript.src);
    const header = document.querySelector('header');
    if (!header || location.protocol === 'file:') return;

    const AREAS = ['Dimension 1', 'Dimension 2', 'Dimension 3', 'Restaurant', 'Runes', 'General'];
    const BATCH = 8;

    const box = document.createElement('div');
    box.id = 'search';
    box.innerHTML = `
        <div class="search-field">
            <input type="search" placeholder="Search the wiki" aria-label="Search the wiki"
                autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="search-panel">
            <kbd class="search-key" title="Press / to search">/</kbd>
        </div>
        <div class="search-panel" id="search-panel" hidden>
            <div class="search-areas" role="group" aria-label="Filter by area"></div>
            <p class="search-status" aria-live="polite"></p>
            <ol class="search-results" role="listbox"></ol>
            <div class="search-more"></div>
        </div>`;
    header.appendChild(box);

    const input = box.querySelector('input');
    const panel = box.querySelector('.search-panel');
    const areasEl = box.querySelector('.search-areas');
    const statusEl = box.querySelector('.search-status');
    const list = box.querySelector('.search-results');
    const more = box.querySelector('.search-more');

    let pagefind = null;
    let area = null;          // selected area filter, null = all
    let results = [];         // raw Pagefind results of the current search
    let shown = 0;            // how many of them are rendered
    let loading = false;
    let token = 0;            // ignores answers to outdated searches
    let active = -1;          // keyboard-selected result

    const withHighlight = (url) => {
        const [base, hash] = url.split('#');
        return base + (base.includes('?') ? '&' : '?') + 'highlight=' + encodeURIComponent(input.value.trim()) + (hash ? '#' + hash : '');
    };

    const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

    async function load() {
        if (!pagefind) {
            pagefind = await import(new URL('pagefind/pagefind.js', root).href);
            await pagefind.options({ baseUrl: root.pathname });
            await pagefind.init();
            await pagefind.filters(); // needed before searches report per-area counts
        }
        return pagefind;
    }

    function open(state) {
        panel.hidden = !state;
        input.setAttribute('aria-expanded', String(state));
    }

    function renderAreas(counts) {
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        const chip = (name, label, n) =>
            `<button type="button" class="search-area" data-area="${name ?? ''}" aria-pressed="${area === name}" ${n === 0 && area !== name ? 'disabled' : ''}>${label} <span>${n}</span></button>`;
        areasEl.innerHTML = chip(null, 'All', total) + AREAS.map((a) => chip(a, a, counts[a] ?? 0)).join('');
    }

    function resultHtml(d, i) {
        const page = d.meta.title;
        const subs = (d.sub_results || []).filter((s) => s.url.includes('#') && s.title !== page).slice(0, 2);
        const areaName = d.filters?.Area?.[0] ?? '';
        return `<li class="search-result" role="option" id="search-r${i}">
            <a class="search-page" href="${withHighlight(d.url)}">
                <span class="search-title">${esc(page)}</span>
                <span class="search-where">${esc(areaName)}</span>
                <span class="search-excerpt">${d.excerpt}</span>
            </a>${subs.length ? `<ul class="search-subs">${subs.map((s) => `<li><a href="${withHighlight(s.url)}"><span class="search-title">${esc(s.title)}</span><span class="search-excerpt">${s.excerpt}</span></a></li>`).join('')}</ul>` : ''}
        </li>`;
    }

    async function showMore() {
        if (loading || shown >= results.length) return;
        loading = true;
        const mine = token;
        more.textContent = 'Loading more…';
        const batch = await Promise.all(results.slice(shown, shown + BATCH).map((r) => r.data()));
        if (mine !== token) return;
        list.insertAdjacentHTML('beforeend', batch.map((d, j) => resultHtml(d, shown + j)).join(''));
        shown += batch.length;
        loading = false;
        more.textContent = '';
        // keep filling while the panel isn't scrollable yet
        if (shown < results.length && panel.scrollHeight <= panel.clientHeight + 40) showMore();
    }

    async function run() {
        const q = input.value.trim();
        const mine = ++token;
        loading = false;
        active = -1;
        if (!q) { open(false); return; }
        const pf = await load();
        const res = await pf.debouncedSearch(q, { filters: area ? { Area: area } : {} }, 150);
        if (res === null || mine !== token) return;   // superseded by newer input
        results = res.results;
        shown = 0;
        list.innerHTML = '';
        more.textContent = '';
        panel.scrollTop = 0;
        renderAreas(res.totalFilters?.Area ?? {});
        statusEl.innerHTML = results.length
            ? `${results.length} ${results.length === 1 ? 'page matches' : 'pages match'} <b>${esc(q)}</b>${area ? ` in ${esc(area)}` : ''}`
            : `No pages match <b>${esc(q)}</b>${area ? ` in ${esc(area)}. Try All areas.` : '. Try a shorter word or a stat name, like Rune Luck.'}`;
        open(true);
        await showMore();
    }

    function move(step) {
        const items = [...list.querySelectorAll('a')];
        if (!items.length) return;
        active = Math.max(-1, Math.min(items.length - 1, active + step));
        items.forEach((a, i) => a.classList.toggle('is-active', i === active));
        if (active >= 0) items[active].scrollIntoView({ block: 'nearest' });
        if (active >= items.length - 2) showMore();
    }

    input.addEventListener('input', run);
    input.addEventListener('focus', () => { load(); if (input.value.trim() && list.children.length) open(true); });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
        else if (e.key === 'Enter') {
            const a = list.querySelectorAll('a')[Math.max(active, 0)];
            if (a) location.href = a.href;
        } else if (e.key === 'Escape') { open(false); input.blur(); }
    });
    areasEl.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        area = b.dataset.area || null;
        run();
        input.focus();
    });
    panel.addEventListener('scroll', () => {
        if (panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 200) showMore();
    });
    document.addEventListener('click', (e) => { if (!box.contains(e.target)) open(false); });
    document.addEventListener('keydown', (e) => {
        if (e.key === '/' && document.activeElement !== input && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) {
            e.preventDefault();
            input.focus();
        }
    });

    // Links like tnt.html?search=pickaxe open with the search already run
    const q = new URLSearchParams(location.search).get('search');
    if (q) { input.value = q; run(); }
})();

// ---------- Jump highlights ----------
// Highlights the part of the page a link jumps to (tree node -> table row,
// contents -> heading) and, after a search, the matched words.
(() => {
    const main = document.querySelector('main');
    if (!main) return;

    function clearTargets() {
        document.querySelectorAll('.is-target').forEach((e) => e.classList.remove('is-target'));
    }

    function flash(el) {
        // Rows and tree nodes are highlighted as a whole. Headings and text
        // blocks get an inline highlight that wraps only their text.
        if (!(el instanceof HTMLTableRowElement) && !(el instanceof SVGElement)) {
            let span = el.querySelector(':scope > .target-text');
            if (!span) {
                span = document.createElement('span');
                span.className = 'target-text';
                span.append(...el.childNodes);
                el.append(span);
            }
            el = span;
        }
        // restart the animation even if the same element is hit twice
        el.classList.remove('is-target');
        void el.getBoundingClientRect();
        el.classList.add('is-target');
    }

    function revealInDetails(el) {
        for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
    }

    function highlightHash() {
        const id = decodeURIComponent(location.hash.slice(1));
        if (!id) return;
        const el = document.getElementById(id);
        if (!el) return;
        clearTargets();
        revealInDetails(el);
        const block = el.closest('tr') || el;
        flash(block);
        if (id.startsWith('node-')) {
            const node = document.getElementById('tree-' + id.slice(5));
            if (node) flash(node);
        }
        block.scrollIntoView({ block: 'center' });
    }

    function highlightSearch(q) {
        const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1)
            .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        if (!words.length) return [];
        const re = new RegExp('(' + words.join('|') + ')', 'gi');
        const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT, {
            acceptNode: (n) => n.parentElement.closest('svg, script, style, nav, mark, .infobox')
                ? NodeFilter.FILTER_REJECT
                : re.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
        });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        const marks = [];
        for (const n of nodes) {
            re.lastIndex = 0;
            const frag = document.createDocumentFragment();
            let last = 0;
            n.nodeValue.replace(re, (m, _g, i) => {
                frag.append(n.nodeValue.slice(last, i));
                const mark = document.createElement('mark');
                mark.className = 'search-hit';
                mark.textContent = m;
                frag.append(mark);
                marks.push(mark);
                last = i + m.length;
            });
            frag.append(n.nodeValue.slice(last));
            n.replaceWith(frag);
        }
        return marks;
    }

    function jumpToFirstHit(marks) {
        // skip the page title; prefer a hit that isn't folded away
        const hits = marks.filter((m) => !m.closest('h1'));
        const hit = hits.find((m) => !m.closest('details:not([open])')) || hits[0];
        if (!hit) return;
        revealInDetails(hit);
        hit.classList.add('is-current');
        flash(hit.closest('tr, li, p, h2, h3, h4, dd') || hit);
        hit.scrollIntoView({ block: 'center' });
    }

    function run() {
        const q = new URLSearchParams(location.search).get('highlight');
        const marks = q ? highlightSearch(q) : [];
        if (location.hash) highlightHash();
        else if (marks.length) jumpToFirstHit(marks);
    }

    window.addEventListener('hashchange', highlightHash);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
})();

// ---------- Wide trees ----------
// On narrow screens the trees scroll sideways; start them centred on the tree.
(() => {
    const centre = () => document.querySelectorAll('.tree-wrap').forEach((el) => {
        if (el.scrollWidth > el.clientWidth && el.scrollLeft === 0) {
            // The Star Tree is lopsided, so centre it on its first perk instead
            const start = el.querySelector('#tree-StarMulti');
            const box = start && start.getBoundingClientRect();
            el.scrollLeft = box
                ? box.left + box.width / 2 - el.getBoundingClientRect().left - el.clientWidth / 2
                : (el.scrollWidth - el.clientWidth) / 2;
        }
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', centre);
    else centre();
})();
