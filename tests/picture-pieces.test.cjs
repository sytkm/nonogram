const assert = require('node:assert/strict');
const test = require('node:test');
const loadGame = require('./helpers/image-game.cjs');
const api = loadGame('picture-pieces');

test('背景を除く全マスを重複なく分け、小さな隣接色領域を10マス以上にまとめる', () => {
    const image = api.sampleImage(['11111122220','11111122220']);
    const result = api.buildGameProblem(api.game,image);
    assert.equal(result.pieces.flat().length,20);
    assert.equal(new Set(result.pieces.flat()).size,20);
    assert.ok(result.pieces.every(piece => piece.length>=10));
    assert.equal(result.holes[10],-1);
    assert.equal(result.holes[21],-1);
});

test('孤立した9マスの領域と共有データ内の不正な分割を拒否する', () => {
    const image = api.sampleImage(['11111111101111111111']);
    assert.throws(() => api.buildGameProblem(api.game,image),/10マス/);
    assert.throws(() => api.buildGameProblem(api.game,api.game.sample(),{pieces:[Array.from({length:10},()=>1)]}));
});

test('共有から同じ分割を復元し、配置済みの情報を送らない',async () => {
    const data = api.buildGameProblem(api.game,api.game.sample());
    const url = new URL(await api.gameShareURL('https://example.org/nonogram/image-games.html?start=sample',
        'picture-pieces',data.problem,api.game.options(data)));
    const record = await api.decodePuzzleShare(url.hash,'#game=');
    assert.equal(record.id,'picture-pieces');
    assert.equal(record.state,undefined);
    assert.deepEqual(Array.from(record.options.pieces,piece => piece.length),Array.from(data.pieces,piece => piece.length));
    assert.equal(api.buildGameProblem(api.game,record.problem,record.options).signatures.join('|'),data.signatures.join('|'));
});

test('従来の10マスのピースと並び順のない保存を復元できる', () => {
    const pieces = [Array.from({length:10},(_,i) => i),Array.from({length:10},(_,i) => i+10)];
    const data = api.buildGameProblem(api.game,api.sampleImage(['1'.repeat(20)]),{pieces});
    const state = {placed:[0,null],selected:null};
    assert.equal(api.game.valid(data,state),true);
    let saves = 0;
    const context = {...data,state,update(options) { assert.equal(options.render,false); saves++; }};
    api.game.restore(context);
    const order = state.trayOrder;
    api.game.restore(context);
    assert.equal(state.trayOrder,order);
    assert.equal(saves,1);
    assert.equal(api.game.valid(data,state),true);
});

test('置き場の順番をシャッフルし、保存では重複した順番を拒否する', () => {
    assert.deepEqual(Array.from(api.shufflePieceOrder(4,() => 0)),[1,2,3,0]);
    const data = api.buildGameProblem(api.game,api.game.sample());
    const state = api.game.initial(data);
    assert.equal(api.game.valid(data,state),true);
    state.trayOrder = [0,0];
    assert.equal(api.game.valid(data,state),false);
});

test('10×10のサンプルを選びやすい3つのピースに分ける', () => {
    const data = api.buildGameProblem(api.game,api.game.sample());
    assert.equal(data.width,10);
    assert.equal(data.height,10);
    assert.deepEqual(Array.from(data.pieces,piece => piece.length),[26,12,12]);
});
test('絵合わせは200マスを超える辺と256色を超える配色をそのまま使う', () => {
    const width = 270;
    const palette = Array.from({ length: width }, (_, i) => [i % 256, Math.floor(i / 256), 50]);
    const row = Array.from({ length: width }, (_, i) => i);
    const problem = { matrix: [row], palette, blank: width };
    const data = api.buildGameProblem(api.game, problem);
    assert.equal(data.width, width);
    assert.equal(data.problem.palette.length, width + 1);
    assert.deepEqual(Array.from(data.problem.palette[width]), palette.at(-1));
    assert.equal(data.pieces.flat().length, width);
});
