const assert = require('node:assert/strict');
const test = require('node:test');
const api = require('./helpers/image-game.cjs')('pixel-jewel');

test('斜めのつながりを含め、置き場が埋まっても近い順の残りを選択し続ける', () => {
    const data = {width:3,height:3,pixels:[2,0,0,0,2,0,0,0,2]};
    const state = {board:[1,0,0,0,1,0,0,0,1],tray:[2,2,2,2,2,2,2,2,2,0]};
    const picked = api.jewelSource(data,state,'board',0);
    assert.deepEqual([...picked.indices],[0,4,8]);
    assert.equal(api.moveJewels(data,state,picked,'tray',9),1);
    assert.deepEqual([...picked.indices],[4,8]);
    assert.equal(state.board[0],0);
    assert.equal(api.moveJewels(data,state,picked,'tray',9),0);
    assert.deepEqual([...picked.indices],[4,8]);
});

test('正解へ直接移し、固定したジュエルを選べない', () => {
    const data = {width:2,height:2,pixels:[1,1,2,2]};
    const state = {board:[2,2,1,1],tray:Array(10).fill(0)};
    assert.equal(api.moveJewels(data,state,api.jewelSource(data,state,'board',0),'tray',0),2);
    const picked = api.jewelSource(data,state,'board',2);
    assert.equal(api.moveJewels(data,state,picked,'board',0),2);
    assert.deepEqual([...picked.indices],[]);
    assert.equal(api.jewelSource(data,state,'board',0),null);
    assert.equal(api.moveJewels(data,state,api.jewelSource(data,state,'tray',0),'board',2),2);
    assert.equal(api.jewelSolved(data,state),true);
});

test('10×10のサンプルは色違いのジュエルが複数あり、実際の一括移動で解ける', () => {
    const data = api.buildGameProblem(api.game,api.game.sample());
    assert.equal(data.width,10);
    assert.equal(data.height,10);
    assert.ok(data.initialBoard.filter((color,i) => color !== data.pixels[i]).length > 10);
    assert.equal(api.jewelGreedySolves(data,data.initialBoard),true);
});

test('背景色のジュエルは移動先の空きと別の色として扱う', () => {
    const image = api.sampleImage(['0011','0011']);
    const data = api.buildGameProblem(api.game,image);
    const state = api.game.initial(data);
    assert.notEqual(data.background,0);
    assert.equal(data.target[0],data.background);
    assert.ok(state.board.every(Boolean));
    assert.equal(state.board.filter(color => color === data.background).length,4);
    assert.equal(api.jewelGreedySolves(data,state.board),true);
});

test('置き場は左詰めで同色をまとめ、取り出した色の残りを新しい位置で選択する', () => {
    const state = {board:[0],tray:[2,2,1,1,1,3,0,0,0,0]};
    api.groupJewelTray(state.tray);
    assert.deepEqual(state.tray,[2,2,1,1,1,3,0,0,0,0]);
    const data = {width:1,height:1,pixels:[1]};
    const picked = api.jewelSource(data,state,'tray',3);
    assert.equal(api.moveJewels(data,state,picked,'board',0),1);
    assert.deepEqual(state.tray,[2,2,1,1,3,0,0,0,0,0]);
    assert.deepEqual([...picked.indices],[2,3]);
    const packed = [2,0,1,2,0,1,0,0,0,0];
    api.groupJewelTray(packed);
    assert.deepEqual(packed,[2,2,1,1,0,0,0,0,0,0]);
});

test('30枠の問題をPixel Jewelとして共有し、進捗を含めない', async () => {
    const data = api.buildGameProblem(api.game,api.sampleImage(['12','00']));
    const url = new URL(await api.gameShareURL('https://example.org/image-games.html','pixel-jewel',data.problem,api.game.options(data)));
    const shared = await api.decodePuzzleShare(url.hash,'#game=');
    assert.equal(shared.id,'pixel-jewel');
    assert.equal(shared.options.slots,30);
    assert.equal(shared.state,undefined);
    const opened = api.buildGameProblem(api.game,shared.problem,shared.options);
    assert.equal(api.game.initial(opened).tray.length,30);
});

test('初期の色違いの多くが同じ色のまとまりに入り、段階解放の置き場で解ける', () => {
    const data = api.buildGameProblem(api.game,api.game.sample());
    const wrong = data.initialBoard.flatMap((color,i) => color === data.target[i] ? [] : [i]);
    const grouped = wrong.filter(i => api.gridNeighbors(i,data.width,data.height,true)
        .some(j => data.initialBoard[j] === data.initialBoard[i] && data.initialBoard[j] !== data.target[j]));
    assert.ok(grouped.length >= wrong.length*.9);
    assert.equal(api.game.initial(data).tray.length,30);
    assert.equal(api.jewelGreedySolves(data,data.initialBoard),true);
});

test('3色が同数なら全マスを色違いにでき、多数色があるときも初期の正解を必要な数に抑える', () => {
    for (const [rows,expected] of [[['111','222','333'],0],[['1111','1111','2233'],4]]) {
        const data = api.buildGameProblem(api.game,api.sampleImage(rows));
        const fixed = data.initialBoard.filter((color,i) => color === data.target[i]).length;
        assert.equal(fixed,expected);
        assert.equal(api.jewelGreedySolves(data,data.initialBoard),true);
    }
});

test('未完成が6色なら10枠から4枠ずつ解放し、5色で30枠に達する', () => {
    const target = [1,2,3,4,5,6];
    const board = [2,3,4,5,6,1];
    const data = {width:6,height:1,pixels:target,initialUnfinishedColors:api.jewelUnfinishedColors(target,board)};
    const state = {board,tray:Array(30).fill(0)};
    assert.equal(api.jewelTrayCapacity(data,state),10);
    const picked = api.jewelSource(data,state,'board',0);
    assert.equal(api.moveJewels(data,state,picked,'tray',10),0);
    assert.deepEqual([...picked.indices],[0]);
    assert.equal(api.moveJewels(data,state,picked,'tray',0),1);
    for (let color=1; color<=5; color++) {
        assert.equal(api.jewelTrayCapacity(data,state),10 + 4*(color-1));
        const from = 6-color;
        const hole = color === 1 ? 0 : from+1;
        assert.equal(api.moveJewels(data,state,api.jewelSource(data,state,'board',from),'board',hole),1);
    }
    assert.equal(api.jewelTrayCapacity(data,state),30);
});

test('未完成が2色なら22枠で始まり、固定済みの色を足さずクリア時に30枠になる', () => {
    const target = [1,2,3];
    const board = [2,1,3];
    const data = {width:3,height:1,pixels:target,initialUnfinishedColors:api.jewelUnfinishedColors(target,board)};
    const state = {board,tray:Array(30).fill(0)};
    assert.equal(api.jewelTrayCapacity(data,state),22);
    assert.equal(api.moveJewels(data,state,api.jewelSource(data,state,'board',0),'tray',21),1);
    assert.equal(api.jewelTrayCapacity(data,state),22);
    assert.equal(api.moveJewels(data,state,api.jewelSource(data,state,'board',1),'board',0),1);
    assert.equal(api.jewelTrayCapacity(data,state),26);
    assert.equal(api.moveJewels(data,state,api.jewelSource(data,state,'tray',0),'board',1),1);
    assert.equal(api.jewelTrayCapacity(data,state),30);
    assert.ok(api.jewelSolved(data,state));
});

test('旧20枠版の共有データを現行版の問題として扱わない', () => {
    const original = api.buildGameProblem(api.game,api.game.sample());
    assert.throws(() => api.buildGameProblem(api.game,original.problem,{board:original.initialBoard,slots:20}),
        /置き場の枠数が不正/);
});

test('斜めにつながる領域をまとめ、同じ大きさの領域は盤面での出現順を保つ', () => {
    const image = api.sampleImage(['1231','2142','3413','4324']);
    const data = api.buildGameProblem(api.game,image);
    const groups = api.jewelColorRegions(data.target,4,4);
    assert.deepEqual(Array.from(groups,group => Array.from(group.regions,r => [...r.cells])),[
        [[0,5,10],[3]], [[1,4],[7],[14]], [[8,13],[2],[11]], [[6,9,12],[15]],
    ]);
    assert.deepEqual([...data.initialBoard],[2,3,4,2, 3,2,1,3, 4,1,2,4, 1,4,3,1]);
});
