async function setupImageGamePage() {
    const url = new URL(location.href);
    let shared;
    if (url.hash) {
        try { shared = await decodePuzzleShare(url.hash, gameSharePrefix); } catch { /* reported below */ }
    }
    const id = url.searchParams.get('game') ?? shared?.id;
    const game = imageGames.get(id);
    const message = text => { byId('game-message').textContent = text; };
    function read(key) {
        try { return JSON.parse(localStorage.getItem(gameKey(key))); }
        catch { return null; }
    }
    function readPlayableSave() {
        const record = read(id);
        if (record?.version !== 1) return null;
        try {
            const data = buildGameProblem(game, record.problem, record.options);
            return game.valid(data, record.state) ? {record, data} : null;
        } catch { return null; }
    }
    const save = record => localStorage.setItem(gameKey(id),JSON.stringify(record));
    const errorMessage = '問題を開けませんでした。サンプルを選ぶか、ホームで元の画像を選び直してください。';

    function listEntry(name, sample, resume) {
        const section = document.createElement('section');
        section.className = 'extra-game-entry';
        const title = document.createElement('h2');
        title.textContent = name;
        const controls = document.createElement('div');
        controls.className = 'toolbar-group';
        for (const [href,label] of [[sample,'サンプルで遊ぶ'],[resume,'続きから遊ぶ']]) {
            if (!href) continue;
            const link = document.createElement('a');
            link.className = 'action-link';
            link.href = href;
            link.textContent = label;
            link.setAttribute('aria-label',name + 'の' + label);
            controls.append(link);
        }
        section.append(title,controls);
        byId('game-list').append(section);
    }

    function showList() {
        listEntry('ノノグラム','./?sample');
        listEntry('塗り絵','./?paint-sample');
        for (const [key,entry] of imageGames) {
            let resume;
            try {
                if (read(key)?.version === 1) resume = '?game=' + key + '&start=resume';
            } catch { /* storage unavailable */ }
            listEntry(entry.name,'?game=' + key + '&start=sample',resume);
        }
    }

    async function start() {
        if (!game) { showList(); if (id || url.hash) message(errorMessage); return; }
        byId('game-title').textContent = game.name;
        document.title = game.name + ' | 画像で遊ぶパズル';
        byId('game-guide').textContent = game.guide ?? '';
        byId('game-guide').hidden = !game.guide;
        try {
            const kind = url.searchParams.get('start');
            let record;
            let fromSave = kind === 'resume' && !url.hash;
            const previous = readPlayableSave();
            const expected = previous?.record ?? read(id);
            if (url.hash) {
                record = shared?.id === id ? shared : null;
            } else if (kind === 'resume') {
                record = previous?.record;
            } else if (kind === 'draft') {
                record = JSON.parse(sessionStorage.getItem(gameDraftKey(id)));
            } else if (kind === 'sample') {
                record = {version:1, problem:game.sample(), options:game.sampleOptions?.()};
            }
            if (record?.version !== 1) throw Error(errorMessage);
            let data = fromSave ? previous.data : buildGameProblem(game, record.problem, record.options);
            if (!fromSave && previous) {
                const {width, height} = previous.data;
                const status = game.savedStatus?.(previous.record.state) ??
                    (previous.record.clock?.finished ? 'クリア済み' : '未クリア');
                const choice = await chooseSavedGame(game.name + ' · ' + width + '×' + height + 'マス · ' + status);
                if (choice === 'resume') {
                    fromSave = true;
                    record = previous.record;
                    data = previous.data;
                } else if (choice !== 'new') {
                    showList();
                    byId('game-title').focus();
                    return;
                }
            }
            let state = fromSave ? record.state : game.initial(data);
            const playClock = restoreGameClock(fromSave ? record.clock : null);
            let paused = false;
            loadBoardSettings();
            byId('game-play').hidden = false;
            const resultDialog = byId('game-result');
            const resultButton = byId('game-result-open');
            const body = byId('game-body');
            let expectedId = expected?.recordId;
            let expectedRevision = expected?.revision;
            let saving = true;
            const ownRecord = (fromSave && record.recordId) || String(Date.now()) + '-' + Math.random();
            const context = {
                ...data, body, message,
                get state() { return state; },
                get paused() { return paused; },
                get active() { return !paused && !document.hidden; },
                elapsed: playClock.elapsed,
                setPaused(value) { paused = value; },
                update({render = true, persist = true} = {}) {
                    if (persist && saving) {
                        try {
                            const current = read(id);
                            if (current?.recordId !== expectedId || current?.revision !== expectedRevision) {
                                saving = false;
                                byId('game-storage-note').textContent = '別の画面でゲームが保存されました。この画面の進み具合は保存されません。';
                            } else {
                                const revision = String(Date.now()) + '-' + Math.random();
                                save({version:1,recordId:ownRecord,revision,problem:data.problem,
                                    options:game.options?.(data,state),state,clock:playClock.snapshot()});
                                expectedId = ownRecord;
                                expectedRevision = revision;
                            }
                        } catch {
                            saving = false;
                            byId('game-storage-note').textContent = '進み具合を保存できませんでした。このまま遊べますが、ページを閉じると今回の進み具合が失われる場合があります。';
                        }
                    }
                    if (render) renderGame();
                },
                advanceClock(solved) {
                    if (solved) playClock.finish();
                    else if (context.active) playClock.start();
                },
                clearResult() {
                    playClock.undoFinish(context.active);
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
                const selector = '.extra-board-window, .extra-tray';
                const positions = game.persistentBoard ? [] : Array.from(body.querySelectorAll(selector),
                    element => [element.scrollLeft,element.scrollTop]);
                if (!game.persistentBoard) body.replaceChildren();
                game.render(context);
                if (!game.persistentBoard) {
                    body.querySelectorAll(selector).forEach((element,index) => {
                        if (positions[index]) [element.scrollLeft,element.scrollTop] = positions[index];
                    });
                    if (focus) [...body.querySelectorAll('[data-focus]')].find(element => element.dataset.focus === focus)?.focus({preventScroll:true});
                }
            }
            context.reset = () => {
                if (!confirm('この問題を最初からやり直しますか？')) return false;
                game.cleanup?.(context);
                state = game.initial(data);
                playClock.reset();
                resultButton.hidden = true;
                message('');
                context.update();
                game.afterReset?.(context);
                return true;
            };
            byId('game-reset').onclick = context.reset;
            resultButton.onclick = () => { if (!resultDialog.open) resultDialog.showModal(); };
            resultDialog.addEventListener('close',() => {
                const target = resultButton.hidden
                    ? body.querySelector('button[aria-disabled="false"]') ?? byId('game-menu-open')
                    : resultButton;
                target.focus({preventScroll:true});
            });
            resultDialog.addEventListener('click',event => {
                const rect = resultDialog.getBoundingClientRect();
                if (event.target === resultDialog && (event.clientX < rect.left || event.clientX > rect.right ||
                    event.clientY < rect.top || event.clientY > rect.bottom)) resultDialog.close();
            });
            byId('game-share').onclick = () => copyGameLink(url,id,data.problem,game.options?.(data,state),
                byId('game-share-fallback'),byId('game-share-url'),message);
            setupGamePlayHeader(context,playClock,game);
            if (fromSave) game.restore?.(context);
            renderGame();
            const result = game.result?.(context);
            if (result) { playClock.finish(); context.complete(...result,false); }
            if (!fromSave) context.update({render:false});
            byId('game-title').focus();
        } catch (error) { message(error.message || errorMessage); showList(); }
    }
    await start().finally(finishGameLoading);
}
function restoreGameClock(saved) {
    const elapsed = Number.isFinite(saved?.elapsed) && saved.elapsed >= 0 ? saved.elapsed : 0;
    return createPlayClock(undefined,{elapsed,started:saved?.started === true,finished:saved?.finished === true});
}

function setupGamePlayHeader(context,clock,game) {
    const header = byId('game-play-header');
    const pause = byId('pause-play');
    const menu = byId('game-menu');
    const options = byId('game-options');
    const guide = byId('game-how-to');
    const actions = byId('game-menu-actions');
    const opener = byId('game-menu-open');
    const setting = byId('game-show-symbols');
    const streamFast = byId('game-stream-fast');
    streamFast.closest('label').hidden = !game.streamSpeed;
    streamFast.onchange = () => saveBoardSetting('streamFast',streamFast.checked);
    const streamLimit = byId('game-stream-limit');
    streamLimit.closest('label').hidden = !game.streamSpeed;
    streamLimit.onchange = () => {
        context.streamLimit = Number(streamLimit.value);
        if (context.streamRun) context.streamRun.refresh();
        else context.update({persist:false});
    };
    const pieceSound = byId('game-piece-sound');
    pieceSound.closest('label').hidden = !game.placementSound;
    const readout = byId('play-time');
    const pausedNotice = byId('pause-message');
    const updateReadout = () => {
        const time = formatPlayTime(clock.elapsed());
        if (readout.textContent !== time) readout.textContent = time;
        pause.disabled = clock.snapshot().finished;
    };
    function setPaused(value) {
        context.setPaused(value);
        pause.toggleAttribute('data-paused',value);
        byId('game-pause-label').textContent = value ? '再開' : '一時停止';
        byId('game-play').hidden = value;
        pausedNotice.hidden = !value;
        if (value) clock.suspend();
        else if (!document.hidden) clock.resume();
        updateReadout();
        if (value) {
            if (clock.snapshot().started && !clock.snapshot().finished) context.update({render:false});
        } else {
            context.boardViewport?.refreshViewport();
        }
    }
    header.hidden = false;
    byId('game-nav').hidden = true;
    byId('game-title').classList.add('extra-visually-hidden');
    document.body.classList.add('image-game-playing');
    const home = document.createElement('a');
    home.href = './';
    home.className = 'action-link';
    home.textContent = 'ホームに戻る';
    const settings = gameButton('設定',() => {
        menu.close();
        setting.checked = boardSetting('showSymbols');
        pieceSound.checked = boardSetting('pieceSound');
        streamFast.checked = boardSetting('streamFast');
        options.showModal();
    });
    options.addEventListener('close',() => opener.focus({preventScroll:true}));
    for (const step of game.howTo) {
        const item = document.createElement('li');
        item.textContent = step;
        byId('game-how-to-steps').append(item);
    }
    const note = byId('game-how-to-note');
    note.textContent = game.howToNote ?? '';
    note.hidden = !game.howToNote;
    const howTo = gameButton('遊び方',() => {
        menu.close();
        guide.showModal();
    });
    howTo.setAttribute('aria-haspopup','dialog');
    howTo.setAttribute('aria-controls',guide.id);
    guide.addEventListener('close',() => opener.focus({preventScroll:true}));
    guide.addEventListener('click',event => {
        if (event.target !== guide) return;
        const rect = guide.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) guide.close();
    });
    // ノノグラム同様、Safari のページ拡大をプレイ面だけで抑える。
    for (const type of ['gesturestart','gesturechange']) {
        document.addEventListener(type,event => {
            if (!document.querySelector('dialog[open]') &&
                event.target.closest?.('#game-play-header, #game-play, #pause-message')) event.preventDefault();
        },{passive:false});
    }
    const share = gameButton('問題の共有リンクをコピー',() => {
        menu.close();
        byId('game-share').click();
    });
    const reset = gameButton('最初からやり直す',() => {
        menu.close();
        if (context.reset()) setPaused(false);
    });
    if (game.resultActions) {
        const result = byId('game-result');
        const heading = document.createElement('div');
        heading.className = 'dialog-heading';
        heading.append(byId('game-result-title'),result.querySelector('form'));
        const resultActions = document.createElement('div');
        resultActions.className = 'play-menu-actions';
        const restart = gameButton(reset.textContent,() => {
            if (!context.reset()) return;
            setPaused(false);
            result.close();
        });
        resultActions.append(restart,home.cloneNode(true));
        result.prepend(heading);
        result.append(resultActions);
    }
    actions.append(share);
    actions.append(settings);
    actions.append(howTo,reset,home);
    opener.onclick = () => menu.showModal();
    menu.addEventListener('close',() => {
        if (!document.querySelector('dialog[open]')) opener.focus({preventScroll:true});
    });
    pause.onclick = () => setPaused(!context.paused);
    pieceSound.onchange = () => saveBoardSetting('pieceSound',pieceSound.checked);
    setting.onchange = () => { saveBoardSetting('showSymbols',setting.checked); context.update({render:!context.streamRun,persist:false}); };
    window.addEventListener('storage',event => {
        if (event.key && event.key !== boardSettingsKey) return;
        delete boardSettings.showSymbols;
        delete boardSettings.pieceSound;
        delete boardSettings.streamFast;
        loadBoardSettings();
        setting.checked = boardSetting('showSymbols');
        pieceSound.checked = boardSetting('pieceSound');
        streamFast.checked = boardSetting('streamFast');
        context.update({render:!context.streamRun,persist:false});
    });
    document.addEventListener('visibilitychange',() => {
        if (document.hidden) {
            clock.suspend();
            if (clock.snapshot().started && !clock.snapshot().finished) context.update({render:false});
        } else if (!context.paused) clock.resume();
        updateReadout();
    });
    if (!document.hidden) clock.resume();
    window.setInterval(updateReadout,250);
    updateReadout();
}

setupImageGamePage();
