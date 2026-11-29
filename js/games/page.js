async function setupImageGamePage() {
    const url = new URL(location.href);
    let shared;
    if (url.hash) {
        try { shared = await decodePuzzleShare(url.hash, gameSharePrefix); } catch { /* reported below */ }
    }
    const id = url.searchParams.get('game') ?? shared?.id;
    const game = imageGames.get(id);
    const message = text => { byId('game-message').textContent = text; };
    const read = (storage, key) => JSON.parse(window[storage].getItem(key));
    const save = record => localStorage.setItem(gameKey(id), JSON.stringify(record));
    const errorMessage = '保存された問題や共有リンクを開けませんでした。サンプルか元の画像から開き直してください。';

    function showList() {
        for (const [key, entry] of imageGames) {
            const section = document.createElement('section');
            section.className = 'extra-game-entry';
            const title = document.createElement('h2');
            title.textContent = entry.name;
            const controls = document.createElement('div');
            controls.className = 'toolbar-group';
            for (const [action, label] of [['sample','サンプルで遊ぶ'],['resume','続きから']]) {
                if (action === 'resume') {
                    try { if (!read('localStorage', gameKey(key))) continue; }
                    catch { continue; }
                }
                const link = document.createElement('a');
                link.className = 'action-link';
                link.href = '?game=' + key + '&start=' + action;
                link.textContent = label;
                link.setAttribute('aria-label', entry.name + 'の' + label);
                controls.append(link);
            }
            section.append(title,controls);
            byId('game-list').append(section);
        }
    }

    async function start() {
        if (!game) { showList(); if (id || url.hash) message(errorMessage); return; }
        byId('game-title').textContent = game.name;
        document.title = game.name + ' | 画像で遊ぶパズル';
        byId('game-guide').textContent = game.guide;
        try {
            const kind = url.searchParams.get('start');
            let record;
            let fromSave = false;
            if (url.hash) {
                record = shared?.id === id ? shared : null;
            } else if (kind === 'resume') {
                record = read('localStorage', gameKey(id));
                fromSave = true;
            } else if (kind === 'draft') {
                record = read('sessionStorage', gameDraftKey(id));
            } else if (kind === 'sample') {
                record = {version:1, problem:game.sample(), options:game.sampleOptions?.()};
            }
            if (record?.version !== 1) throw Error(errorMessage);
            const data = buildGameProblem(game, record.problem, record.options);
            if (fromSave && !game.valid(data, record.state)) throw Error(errorMessage);
            let state = fromSave ? record.state : game.initial(data);
            byId('game-play').hidden = false;
            const resultDialog = byId('game-result');
            const resultButton = byId('game-result-open');
            const body = byId('game-body');
            let previous;
            try { previous = read('localStorage', gameKey(id)); } catch { /* storage unavailable */ }
            let lastRevision = fromSave ? previous?.revision : undefined;
            let saving = true;
            let ownRecord = previous?.recordId && fromSave ? previous.recordId : String(Date.now()) + '-' + Math.random();
            const context = {
                ...data, body, message,
                get state() { return state; },
                update({render = true, persist = true} = {}) {
                    if (persist && saving) {
                        try {
                            const current = read('localStorage', gameKey(id));
                            const changed = current && (current.recordId !== ownRecord || current.revision !== lastRevision);
                            if (changed && !confirm('このパズルの前回の保存を、この問題で上書きしますか？')) {
                                saving = false;
                                byId('game-storage-note').textContent = '前回の保存を保持しています。この問題は保存されません。';
                            }
                            if (saving) {
                                lastRevision = String(Date.now()) + '-' + Math.random();
                                save({version:1,recordId:ownRecord,revision:lastRevision,problem:data.problem,
                                    options:game.options?.(data,state),state});
                            }
                        } catch {
                            saving = false;
                            byId('game-storage-note').textContent = '保存できませんでした。このページで遊び続けられます。';
                        }
                    }
                    if (render) renderGame();
                },
                clearResult() {
                    resultButton.hidden = true;
                },
                complete(title, content, open = true) {
                    byId('game-result-title').textContent = title;
                    byId('game-result-body').replaceChildren(...content);
                    resultButton.hidden = false;
                    if (open) resultButton.click();
                },
            };
            function renderGame() {
                const focus = document.activeElement?.dataset.focus;
                body.replaceChildren();
                game.render(context);
                if (focus) [...body.querySelectorAll('[data-focus]')].find(element => element.dataset.focus === focus)?.focus({preventScroll:true});
            }
            byId('game-reset').onclick = () => {
                if (!confirm('この問題を最初からやり直しますか？')) return;
                game.cleanup?.(context);
                state = game.initial(data);
                resultButton.hidden = true;
                message('');
                context.update();
            };
            resultButton.onclick = () => { if (!resultDialog.open) resultDialog.showModal(); };
            resultDialog.addEventListener('close',() => resultButton.focus({preventScroll:true}));
            resultDialog.addEventListener('click',event => {
                const rect = resultDialog.getBoundingClientRect();
                if (event.target === resultDialog && (event.clientX < rect.left || event.clientX > rect.right ||
                    event.clientY < rect.top || event.clientY > rect.bottom)) resultDialog.close();
            });
            byId('game-share').onclick = async () => {
                const fallback = byId('game-share-fallback');
                fallback.hidden = true;
                try {
                    const link = await gameShareURL(url, id, data.problem, game.options?.(data,state));
                    if (!link) return message('共有リンクが長すぎます。画像の色やマス数を減らしてください。');
                    try {
                        await navigator.clipboard.writeText(link);
                        message('共有リンクをコピーしました。');
                    } catch {
                        fallback.hidden = false;
                        byId('game-share-url').value = link;
                        byId('game-share-url').focus();
                        byId('game-share-url').select();
                    }
                } catch { message('このブラウザでは共有リンクを作れませんでした。'); }
            };
            if (fromSave) game.restore?.(context);
            renderGame();
            const result = game.result?.(context);
            if (result) context.complete(...result,false);
            byId('game-title').focus();
        } catch (error) { message(error.message || errorMessage); showList(); }
    }
    start();
}
setupImageGamePage();
