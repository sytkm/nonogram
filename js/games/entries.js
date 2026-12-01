let previewGameImage;
let previewGameSource;

function gamePageURL(id, start) {
    const url = new URL('image-games.html', location.href);
    url.searchParams.set('game',id);
    if (start) url.searchParams.set('start',start);
    return url;
}

function updateImageGamePreview(puzzle, source) {
    previewGameSource = source;
    previewGameImage = puzzle;
    const ready = Boolean(puzzle);
    byId('preview-image-games').querySelectorAll('button').forEach(button => { button.disabled = button.dataset.sourceImage ? !source : !ready; });
    byId('preview-image-game-shares').querySelectorAll('button').forEach(button => { button.disabled = button.dataset.sourceImage ? !source : !ready; });
    byId('preview-image-game-copy').hidden = true;
    byId('preview-image-game-share-status').textContent = '';
    byId('image-game-launch-status').textContent = '';
}

function addImageGameEntries() {
    const launchStatus = byId('image-game-launch-status');
    const shareStatus = byId('preview-image-game-share-status');
    for (const [id,game] of imageGames) {
        const link = document.createElement('a');
        link.className = 'action-link';
        link.textContent = game.name + 'のサンプル';
        link.href = gamePageURL(id,'sample').href;
        byId('sample-image-games').append(link);
        const launch = gameButton(game.name,async () => {
            const selection = previewGameImage;
            const source = previewGameSource;
            try {
                const puzzle = game.useSourceImage ? source?.() : selection;
                if (!puzzle) return;
                const data = buildGameProblem(game,puzzle);
                const options = game.options?.(data,game.initial(data));
                const record = {version:1,problem:data.problem,options};
                const page = gamePageURL(id,'draft');
                try {
                    sessionStorage.setItem(gameDraftKey(id),JSON.stringify(record));
                    location.assign(page.href);
                } catch {
                    const href = await gameShareURL(page,id,data.problem,options);
                    if (!href) throw Error('画像の色やマス数を減らしてください。');
                    if (previewGameImage === selection && previewGameSource === source) location.assign(href);
                }
            } catch (error) { launchStatus.textContent = error.message; }
        });
        launch.disabled = true;
        if (game.useSourceImage) {
            launch.dataset.sourceImage = 'true';
            launch.setAttribute('aria-describedby','picture-pieces-source-help image-game-launch-status');
        }
        else launch.setAttribute('aria-describedby','image-game-launch-status');
        byId('preview-image-games').append(launch);
        const share = gameButton(game.name+'の共有リンクをコピー',async () => {
            if (game.useSourceImage ? !previewGameSource : !previewGameImage) return;
            shareStatus.textContent = '';
            byId('preview-image-game-copy').hidden = true;
            try {
                const data = buildGameProblem(game,game.useSourceImage ? previewGameSource() : previewGameImage);
                await copyGameLink(gamePageURL(id),id,data.problem,game.options?.(data,game.initial(data)),
                    byId('preview-image-game-copy'),byId('preview-image-game-url'),text => { shareStatus.textContent = text; });
            } catch (error) { shareStatus.textContent = error.message; }
        });
        share.disabled = true;
        if (game.useSourceImage) share.dataset.sourceImage = 'true';
        byId('preview-image-game-shares').append(share);
    }
}
addImageGameEntries();

function renderImageGameResumes() {
    const container = byId('resume-image-games');
    container.replaceChildren();
    for (const [id,game] of imageGames) {
        try {
            const record = JSON.parse(localStorage.getItem(gameKey(id)));
            if (record?.version !== 1) continue;
        } catch { continue; }
        const link = document.createElement('a');
        link.className = 'action-link';
        link.href = gamePageURL(id,'resume').href;
        link.textContent = game.name + 'の続きから';
        container.append(link);
    }
    container.hidden = !container.children.length;
}
renderImageGameResumes();
window.addEventListener('pageshow',renderImageGameResumes);
window.addEventListener('storage',event => {
    if (!event.key || event.key.startsWith('nonogram:game:')) renderImageGameResumes();
});
