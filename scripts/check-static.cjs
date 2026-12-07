const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// This is a check for this repository's classic-script HTML, not an HTML validator.
function checkStatic(root) {
    const errors = [];
    const parse = (source, filename) => {
        try { new vm.Script(source, { filename }); }
        catch (error) { errors.push(filename+': '+error.message); }
    };
    function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const file = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(file);
            else if (entry.isFile() && file.endsWith('.js')) parse(fs.readFileSync(file, 'utf8'), file);
        }
    }
    walk(path.join(root, 'js'));
    for (const file of fs.readdirSync(root).filter(file => file.endsWith('.html'))) {
        const html = fs.readFileSync(path.join(root, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
        const scripts = [];
        const attr = (tag, name) => new RegExp('\\b'+name+'\\s*=\\s*(["\'])(.*?)\\1', 'i').exec(tag)?.[2];
        const localFile = url => {
            if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) return null;
            return path.resolve(root, decodeURIComponent(url.split(/[?#]/)[0]).replace(/^\//, ''));
        };
        for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>|<link\b([^>]*)>/gi)) {
            const tag = match[1] ?? match[3];
            const isScript = match[1] !== undefined;
            if (!isScript && !/\bstylesheet\b/i.test(attr(tag, 'rel') || '')) continue;
            const url = attr(tag, isScript ? 'src' : 'href');
            let source = match[2] || '';
            if (url) {
                const target = localFile(url);
                if (!target) continue;
                if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
                    errors.push(file+': missing asset '+url);
                    continue;
                }
                source = fs.readFileSync(target, 'utf8');
            }
            const type = attr(tag, 'type');
            if (isScript && (!type || /^(?:text|application)\/javascript$/i.test(type))) {
                parse(source, file+': '+(url || 'inline script'));
                scripts.push(source);
            }
        }
        // Compiling together detects duplicate global lexical declarations across script files.
        parse(scripts.join('\n;\n'), file+': combined classic scripts');
    }
    return errors;
}

if (require.main === module) {
    const errors = checkStatic(path.resolve(process.argv[2] || path.join(__dirname, '..')));
    if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
    else console.log('Static scripts and HTML assets: OK');
}
module.exports = checkStatic;
