// 新しい問題を開く前に、同じ保存枠にあるゲームをどうするか選ぶ。
function chooseSavedGame(summary) {
    finishGameLoading();
    const dialog = document.getElementById('replace-game-dialog');
    if (dialog.open) return Promise.resolve('cancel');
    document.getElementById('replace-game-summary').textContent = summary;
    dialog.returnValue = 'cancel';
    return new Promise(resolve => {
        dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
        dialog.showModal();
    });
}
