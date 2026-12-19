// プレイ中のメニュー、遊び方、クリア結果。

function showBoardMenu(selected) {
    for (const button of document.querySelectorAll('.board-menu-button')) {
        const open = button === selected;
        button.setAttribute('aria-expanded', String(open));
        document.getElementById(button.getAttribute('aria-controls')).hidden = !open;
    }
}

function setupBoardMenus() {
    const tools = document.getElementById('board-side-controls');
    for (const button of tools.querySelectorAll('.board-menu-button')) {
        button.onclick = () => {
            const open = button.getAttribute('aria-expanded') === 'false';
            showBoardMenu(open ? button : undefined);
        };
    }

    function closeActiveMenu() {
        const trigger = tools.querySelector('.board-menu-button[aria-expanded="true"]');
        if (!trigger) return false;
        showBoardMenu();
        trigger.focus({ preventScroll: true });
        return true;
    }

    tools.addEventListener('click', event => {
        if (event.target.closest('button[data-close-board-menu]')) closeActiveMenu();
    }, { capture: true });
    document.addEventListener('click', event => {
        if (!event.target.closest('.board-menu, .board-menu-button') &&
            tools.querySelector('.board-menu-button[aria-expanded="true"]')) showBoardMenu();
    });
    tools.addEventListener('keydown', event => {
        if (event.key === 'Escape' && closeActiveMenu()) event.preventDefault();
    });
}

function setupPlayGuide() {
    const playGuide = document.getElementById('play-guide-dialog');
    const resetGuideTabs = setupGuideTabs(playGuide);
    const sample = document.getElementById('play-guide-sample');
    const sharedIntro = document.getElementById('play-guide-shared-intro');
    const playPanel = document.getElementById('play-panel');

    function openGuide(returnTarget, onClose) {
        sample.hidden = Boolean(returnTarget);
        sharedIntro.hidden = !returnTarget;
        const visible = boardSetting('showSymbols', playPanel.hidden ? undefined : activeBoard?.state);
        for (const symbol of playGuide.querySelectorAll('[data-guide-symbol]')) {
            symbol.hidden = !visible;
        }
        resetGuideTabs();
        playGuide.showModal();
        if (returnTarget) {
            playGuide.addEventListener('close', () => {
                returnTarget.focus({ preventScroll: true });
                onClose?.();
            }, { once: true });
        }
    }

    for (const button of document.querySelectorAll('[data-open-play-guide]')) {
        button.onclick = () => {
            if (activeBoard?.state.kind === 'paint-by-number' && !playPanel.hidden) document.getElementById('paint-guide-dialog').showModal();
            else openGuide();
        };
    }

    return (split, onClose) => {
        if (document.querySelector('dialog[open]')) return false;
        const key = 'nonogram:shared-play-guide:v1';
        // Use tab storage when browser-wide storage is blocked. If neither is
        // available, leave the guide available through the play menu.
        for (const storageName of ['localStorage', 'sessionStorage']) {
            try {
                const storage = window[storageName];
                if (storage.getItem(key)) return false;
                storage.setItem(key, '1');
            } catch {
                continue;
            }
            sharedIntro.textContent = split
                ? '閉じると、受け取った分割問題の全体図に進みます。'
                : '閉じると、受け取った問題で遊べます。';
            openGuide(document.getElementById(split ? 'mosaic-panel' : 'canvas'), onClose);
            return true;
        }
        return false;
    };
}


// 最後のマスで指を離すと、同じタップのclickだけが結果画面に届くことがある。
function guardClearResultClick(dialog) {
    const guard = new AbortController();
    const options = { capture: true, signal: guard.signal };
    const release = () => guard.abort();
    dialog.addEventListener('pointerdown', release, options);
    dialog.addEventListener('close', release, options);
    dialog.addEventListener('click', event => {
        if (!event.detail) return; // キーボードや支援技術による起動は通す。
        event.preventDefault();
        event.stopPropagation();
    }, options);
}

function showClearResult(opener, { title = 'クリア！', note = '', download = false, restart = false, mosaic = false, onReturn } = {}) {
    const dialog = document.getElementById('clear-result-dialog');
    if (dialog.open) return;
    document.getElementById('clear-result-title').textContent = title;
    const message = document.getElementById('clear-result-note');
    message.textContent = note.trim();
    message.hidden = !message.textContent;
    document.getElementById('clear-paint-share').hidden = activeBoard?.state.kind !== 'paint-by-number';
    document.getElementById('downl').hidden = !download;
    document.getElementById('clear-mosaic-downloads').hidden = !mosaic;
    const restartButton = document.getElementById('clear-result-restart');
    restartButton.hidden = !restart;
    restartButton.onclick = restart ? () => document.getElementById('restart-board').click() : null;
    const returnButton = document.getElementById('clear-result-return-mosaic');
    returnButton.hidden = !onReturn;
    let returningToMosaic = false;
    returnButton.onclick = onReturn ? () => {
        returningToMosaic = true;
        dialog.close();
    } : null;
    dialog.addEventListener('close', () => {
        if (returningToMosaic) onReturn();
        else if (!dialog.open && opener.getClientRects().length) opener.focus({ preventScroll: true });
    }, { once: true });
    guardClearResultClick(dialog);
    dialog.showModal();
}
