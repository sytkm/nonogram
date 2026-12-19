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

test('見本の準備にかかった時間は制限時間から引かず、再表示も指定秒数から始まる', () => {
    let elapsed = 0, frame, tick;
    const game = require('./helpers/image-game.cjs')('picture-memory',{
        requestAnimationFrame(callback) { frame = callback; },
        setInterval(callback) { tick = callback; return 1; },
        clearInterval() { tick = null; },
    });
    const timer = {};
    const context = {
        state:{views:0,seconds:10},elapsed:()=>elapsed,
        advanceClock(){},message(){},update(){ elapsed += 1500; },
        body:{querySelector:s=>s === '.extra-cell' ? {focus(){}} : timer},
    };
    game.showMemory(context);
    assert.equal(timer.textContent,'残り 10秒');
    frame();
    elapsed += 9500;
    tick();
    assert.equal(timer.textContent,'残り 1秒');
    elapsed += 500;
    tick();
    assert.equal(context.memory,null);
    game.showMemory(context);
    assert.equal(timer.textContent,'残り 10秒');
    context.memory.hide();
    frame();
    assert.equal(tick,null);
    game.showMemory(context);
    assert.equal(context.state.views,2);
});
