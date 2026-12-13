const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

module.exports = function loadGame(name, globals = {}) {
    const context = vm.createContext({ URL, Blob, CompressionStream, DecompressionStream, Response, TextDecoder, atob, btoa, ...globals });
    for (const file of ['puzzle/mosaic-share','puzzle/paint-by-number','games/common','games/'+name]) {
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../../js',file+'.js'),'utf8'),context);
    }
    return { ...context, game:vm.runInContext('imageGames.get('+JSON.stringify(name)+')',context) };
};
