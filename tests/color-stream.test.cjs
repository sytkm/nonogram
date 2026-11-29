const assert = require('node:assert/strict');
const test = require('node:test');
const api = require('./helpers/image-game.cjs')('color-stream');

test('異色に遮られた発射体は待機し、外の色を消して再出発するとクリアできる', () => {
    const data = api.buildGameProblem(api.game,api.game.sample(),api.game.sampleOptions());
    let state = api.game.initial(data);
    state = api.streamMove(data,state,'queue',0).next;
    assert.equal(state.waiting[0].ammo,1);
    assert.equal(state.board.filter(Boolean).length,9);
    state = api.streamMove(data,state,'queue',1).next;
    assert.equal(state.board.filter(Boolean).length,1);
    state = api.streamMove(data,state,'waiting',0).next;
    assert.ok(state.board.every(color => !color));
});

test('待機枠満杯なら残弾がある手だけ拒否し、状態には触れない', () => {
    const data = api.buildGameProblem(api.game,api.game.sample(),api.game.sampleOptions());
    const state = api.game.initial(data);
    state.waiting = Array(5).fill({color:1,ammo:1});
    assert.equal(api.streamMove(data,state,'queue',0).blocked,true);
    assert.equal(state.head[0],0);
    assert.ok(api.streamMove(data,state,'queue',1).next);
});

test('生成した出題を四辺の射線で最後まで解ける', () => {
    const data = api.buildGameProblem(api.game,api.sampleImage(['0124','4403','2121']));
    let state = api.game.initial(data);
    for (const action of data.walkthrough) state = api.streamMove(data,state,...action).next;
    assert.ok(state.board.every(color => !color));
});
