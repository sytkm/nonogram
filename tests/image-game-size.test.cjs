const assert = require('node:assert/strict');
const test = require('node:test');
const loadGame = require('./helpers/image-game.cjs');

for (const id of ['picture-pieces','jewel-coloring','color-stream','picture-memory']) {
    test(id+'は縦・横100マス、共有の復元、101マスの拒否に対応する',async () => {
        const api = loadGame(id);
        const rows = (width,height) => Array.from({length:height},(_,y) =>
            Array.from({length:width},(_,x) => String(1+((x+y)%2))).join(''));
        for (const [width,height] of [[100,1],[1,100]]) {
            const data = api.buildGameProblem(api.game,api.sampleImage(rows(width,height)));
            assert.equal(data.width,width);
            assert.equal(data.height,height);
        }
        const matrix = id === 'picture-pieces' ? rows(100,100) : Array.from({length:100},(_,y) =>
            Array.from({length:100},(_,x) => String(1+((Math.floor(x/10)+Math.floor(y/10))%2))).join(''));
        const data = api.buildGameProblem(api.game,api.sampleImage(matrix));
        const url = new URL(await api.gameShareURL('https://example.org/nonogram/image-games.html',id,data.problem,
            api.game.options(data,api.game.initial(data))));
        const saved = await api.decodePuzzleShare(url.hash,'#game=');
        assert.equal(saved.id,id);
        assert.equal(saved.state,undefined);
        assert.equal(api.buildGameProblem(api.game,saved.problem,saved.options).pixels.length,10000);
        assert.throws(() => api.buildGameProblem(api.game,api.sampleImage(rows(101,1))),/100マス/);
        assert.throws(() => api.buildGameProblem(api.game,api.sampleImage(rows(1,101))),/100マス/);
    });
}
