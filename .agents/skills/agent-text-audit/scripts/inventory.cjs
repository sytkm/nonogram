const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

function inventory(root) {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8' });
    return [...new Set(files.split('\0').filter(Boolean))].sort()
        .filter(file => /\.(md|mdc|rules)$/i.test(file) || /(?:^|\/)\.agents\/skills\/.*\.(yaml|yml)$/i.test(file) || /(?:^|\/)(?:\.cursorrules|\.windsurfrules)$/.test(file) || /(?:^|\/)copilot-instructions\./.test(file))
        .filter(file => { try { return fs.lstatSync(path.join(root, file)).isFile(); } catch { return false; } })
        .map(file => {
            const bytes = fs.readFileSync(path.join(root, file));
            return { path: file, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
        });
}
if (require.main === module) console.log(JSON.stringify(inventory(path.resolve(process.argv[2] || '.')), null, 2));
module.exports = inventory;
