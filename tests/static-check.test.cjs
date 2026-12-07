const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const checkStatic = require('../scripts/check-static.cjs');

function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nonogram-static-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, 'js'));
    fs.writeFileSync(path.join(root, 'js/a.js'), 'const game = 1;');
    fs.writeFileSync(path.join(root, 'style.css'), 'body {}');
    fs.writeFileSync(path.join(root, 'index.html'), '<link rel="stylesheet" href="style.css?v=1"><script src="js/a.js?v=1"></script><script>window.ready = true;</script>');
    return root;
}
test('配信するJSとHTMLの参照先を確認する', () => {
    assert.deepEqual(checkStatic(path.join(__dirname, '..')), []);
});
test('クエリ付きのローカル素材とインラインJSを読める', t => {
    assert.deepEqual(checkStatic(fixture(t)), []);
});
test('CSSの参照切れと別ファイル間のグローバル宣言の衝突を検出する', t => {
    const root = fixture(t);
    fs.unlinkSync(path.join(root, 'style.css'));
    fs.writeFileSync(path.join(root, 'js/b.js'), 'const game = 2;');
    fs.appendFileSync(path.join(root, 'index.html'), '<script src="js/b.js"></script>');
    const errors = checkStatic(root);
    assert.ok(errors.some(error => error.includes('missing asset style.css')));
    assert.ok(errors.some(error => error.includes('combined classic scripts') && error.includes('game')));
});
test('HTMLから直接読まないWorkerとインラインJSの構文エラーも検出する', t => {
    const root = fixture(t);
    fs.writeFileSync(path.join(root, 'js/worker.js'), 'const = ;');
    fs.appendFileSync(path.join(root, 'index.html'), '<script>if (</script>');
    const errors = checkStatic(root);
    assert.ok(errors.some(error => error.includes('worker.js')));
    assert.ok(errors.some(error => error.includes('inline script')));
});
