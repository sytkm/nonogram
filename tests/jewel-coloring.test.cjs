const assert = require('node:assert/strict');
const test = require('node:test');
const api = require('./helpers/image-game.cjs')('jewel-coloring');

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
