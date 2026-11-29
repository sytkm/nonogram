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
