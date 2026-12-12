const assert = require('node:assert/strict');
const test = require('node:test');
const api = require('./helpers/image-game.cjs')('picture-memory');

test('色違い・塗り忘れ・余分な塗りをそれぞれ異なるマスとして数える', () => {
    assert.equal(api.memoryDifference([0,1,2,3],[1,0,1,3]),3);
    assert.equal(api.memoryDifference([0,1,2,3],[0,1,2,3]),0);
});

test('指定した見本時間を引き継ぎ、不正な保存や選択肢外の時間を拒否する', () => {
    const data = api.buildGameProblem(api.game,api.game.sample(),{seconds:30});
    const state = api.game.initial(data);
    assert.equal(state.seconds,30);
    assert.equal(api.game.valid(data,{...state,views:3}),false);
    assert.equal(api.game.valid(data,{...state,ended:'clear'}),false);
    assert.throws(() => api.buildGameProblem(api.game,api.game.sample(),{seconds:12}));
});

test('10×10のサンプルは2色と空白で構成する', () => {
    const data = api.buildGameProblem(api.game,api.game.sample());
    assert.equal(data.width,10);
    assert.equal(data.height,10);
    assert.equal(data.colorCount,2);
    assert.ok(data.pixels.includes(0));
});

test('保存の案内で答えを見て終了した回とクリアした回を区別する', () => {
    assert.equal(api.game.savedStatus({ended:null}), '未クリア');
    assert.equal(api.game.savedStatus({ended:'answer'}), '答えを見て終了');
    assert.equal(api.game.savedStatus({ended:'clear'}), 'クリア済み');
});
