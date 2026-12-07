const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const test = require('node:test');
const inventory = require('../.agents/skills/agent-text-audit/scripts/inventory.cjs');

test('棚卸しは未追跡文書・UTF-8バイト数・skill設定を含め、無視対象と外部リンクを読まない', t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nonogram-inventory-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    execFileSync('git', ['init', '-q', root]);
    fs.writeFileSync(path.join(root, 'AGENTS.md'), '日本語');
    execFileSync('git', ['add', 'AGENTS.md'], { cwd: root });
    fs.writeFileSync(path.join(root, 'space name.md'), 'draft');
    fs.writeFileSync(path.join(root, '.gitignore'), 'ignored.md\n');
    fs.writeFileSync(path.join(root, 'ignored.md'), 'private');
    fs.symlinkSync(path.join(root, 'ignored.md'), path.join(root, 'external.md'));
    fs.mkdirSync(path.join(root, '.agents/skills/demo/agents'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agents/skills/demo/agents/openai.yaml'), 'interface: {}');
    const rows = inventory(root);
    assert.deepEqual(rows.map(row => row.path), ['.agents/skills/demo/agents/openai.yaml', 'AGENTS.md', 'space name.md']);
    assert.equal(rows.find(row => row.path === 'AGENTS.md').bytes, 9);
    assert.match(rows[0].sha256, /^[a-f0-9]{64}$/);
    fs.writeFileSync(path.join(root, 'AGENTS.md'), '変更');
    assert.notEqual(inventory(root)[1].sha256, rows[1].sha256);
});
