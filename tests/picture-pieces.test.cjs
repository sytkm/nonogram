const assert = require('node:assert/strict');
const test = require('node:test');
const loadGame = require('./helpers/image-game.cjs');
const api = loadGame('picture-pieces');

test('背景を除く全マスを重複なく分け、小さな隣接色領域を20マス以上にまとめる', () => {
    const image = api.sampleImage(['11111122220','11111122220']);
    const result = api.buildGameProblem(api.game,image);
    assert.equal(result.pieces.flat().length,20);
    assert.equal(new Set(result.pieces.flat()).size,20);
    assert.ok(result.pieces.every(piece => piece.length>=20));
    assert.equal(result.holes[10],-1);
    assert.equal(result.holes[21],-1);
});

test('1マスと9マスの孤立領域はそれぞれ1ピースにする', () => {
    const image = api.sampleImage(['1'+'0'.repeat(26),'0111122222'+'0'.repeat(6)+'1'.repeat(11)]);
    const result = api.buildGameProblem(api.game,image);
    assert.deepEqual(Array.from(result.pieces,piece => piece.length),[1,9,11]);
    assert.equal(new Set(result.pieces.flat()).size,21);
});

test('つながった領域を10マス未満に分割した共有データと不正な形を拒否する', () => {
    const image = api.sampleImage(['11111111111']);
    assert.throws(() => api.buildGameProblem(api.game,image,{pieces:[[0],[1,2,3,4,5,6,7,8,9,10]]}),/小さなピース/);
    assert.throws(() => api.buildGameProblem(api.game,api.sampleImage(['10000001']),{pieces:[[0,7]]}),/形が不正/);
    assert.throws(() => api.buildGameProblem(api.game,api.game.sample(),{pieces:[Array.from({length:10},()=>1)]}));
});

test('小さい領域は空白5マスまでの近い相手とまとめる', () => {
    const image = api.sampleImage(['1'.repeat(20)+'000001100'+'2'.repeat(20)]);
    const {pieces,holes} = api.buildGameProblem(api.game,image);
    assert.deepEqual(Array.from(pieces,piece => piece.length),[20,22]);
    assert.notEqual(holes[19],holes[25]);
    assert.equal(holes[25],holes[29]);
    assert.equal(holes[27],-1);
    const vertical = api.sampleImage([...Array(20).fill('1'),...Array(5).fill('0'),'2','2']);
    const five = api.buildGameProblem(api.game,vertical);
    assert.deepEqual(Array.from(five.pieces,piece => piece.length),[22]);
});

test('空白1マスを挟んだ領域を同じピースにし、空白はピースに含めない', () => {
    const image = api.sampleImage(['1'.repeat(30)+'0'+'2'.repeat(30)]);
    const {pieces,holes} = api.buildGameProblem(api.game,image);
    assert.deepEqual(Array.from(pieces,piece => piece.length),[60]);
    assert.equal(holes[30],-1);
    assert.equal(holes[29],holes[31]);
});

test('小さな色の領域を結合した結果が50マスを超えても切り直さない', () => {
    const image = api.sampleImage(['1'.repeat(36),'20'.repeat(18)]);
    const {pieces} = api.buildGameProblem(api.game,image);
    assert.equal(pieces.length,1);
    assert.equal(new Set(pieces[0]).size,54);
});

test('共有から同じ分割を復元し、配置済みの情報を送らない',async () => {
    const data = api.buildGameProblem(api.game,api.sampleImage(['1'.repeat(20)+'00000'+'22']));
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

test('10×10のサンプルを20マス以上の2ピースに分ける', () => {
    const data = api.buildGameProblem(api.game,api.game.sample());
    assert.equal(data.width,10);
    assert.equal(data.height,10);
    assert.deepEqual(Array.from(data.pieces,piece => piece.length),[26,24]);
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

test('ドラッグは直接触れた同形のピースを優先し、近接候補が一つの場合だけ補助する', () => {
    const context = {
        width: 5, height: 1, holes: [0,-1,1,-1,2],
        signatures: ['same','same','different'],
        state: {placed: [null,null,null]},
    };
    const drop = x => api.pictureDropCell(context,0,x,5,10,10);
    assert.equal(drop(5),0);
    assert.equal(drop(-4),0);
    assert.equal(drop(15),-1, '二つある同形の近接候補には吸着しない');
    assert.equal(drop(27),2);
    assert.equal(drop(45),-1, '色や形が異なる領域には置けない');
    context.state.placed[0] = 0;
    assert.equal(drop(5),-1, '配置済みの領域は候補にしない');
    assert.equal(drop(15),2);
});

test('36マスで探索を区切っても未所属の先頭マスから分割し、空白は飛ばす', () => {
    const row = '0' + '1'.repeat(72) + '0'.repeat(6) + '2'.repeat(20);
    const {pieces} = api.buildGameProblem(api.game,api.sampleImage([row]));
    const range = (start,length) => Array.from({length},(_,i) => start+i);
    assert.deepEqual(Array.from(pieces,cells => [...cells]),[range(1,36),range(37,36),range(79,20)]);
});
