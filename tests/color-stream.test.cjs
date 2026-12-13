const assert = require('node:assert/strict');
const test = require('node:test');
const api = require('./helpers/image-game.cjs')('color-stream');

test('異色に遮られた発射体は待機し、外の色を消して再出発するとクリアできる', () => {
    const data = api.buildGameProblem(api.game,api.sampleImage(['222','212','222']),{
        queues:[[{color:1,ammo:1}],[{color:2,ammo:8}],[],[]],
        walkthrough:[['queue',0],['queue',1],['waiting',0]],
    });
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
    const data = api.buildGameProblem(api.game,api.sampleImage(['222','212','222']),{
        queues:[[{color:1,ammo:1}],[{color:2,ammo:8}],[],[]],
        walkthrough:[['queue',0],['queue',1],['waiting',0]],
    });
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

test('10×10のサンプルで赤が待機枠に戻り、再投入してクリアできる', () => {
    const data = api.buildGameProblem(api.game,api.game.sample(),api.game.sampleOptions());
    assert.equal(data.width,10);
    assert.equal(data.height,10);
    let state = api.game.initial(data);
    state = api.streamMove(data,state,...data.walkthrough[0]).next;
    assert.equal(state.waiting[0]?.ammo,1);
    for (const action of data.walkthrough.slice(1)) state = api.streamMove(data,state,...action).next;
    assert.ok(state.board.every(color => !color));
});

test('現在と30手分の履歴の待機枠は、消えた色も含めて元の盤面にある色だけを許す', () => {
    const data = api.buildGameProblem(api.game,api.game.sample(),api.game.sampleOptions());
    const state = api.game.initial(data);
    const shot = {color:1, ammo:1};
    state.waiting[0] = shot;
    state.board.fill(0);
    state.history = Array.from({length:30},() => ({
        board:data.pixels.slice(), head:[0,0,0,0], waiting:[null,null,null,null,shot],
    }));
    assert.equal(api.game.valid(data,state),true);
    const last = state.history.at(-1).waiting;
    for (const invalid of [{color:0,ammo:1},{color:4,ammo:1},{color:1,ammo:0},{color:1,ammo:101}]) {
        last[4] = invalid;
        assert.equal(api.game.valid(data,state),false);
        last[4] = shot;
        state.waiting[0] = invalid;
        assert.equal(api.game.valid(data,state),false);
        state.waiting[0] = shot;
    }
    state.history.push(state.history[0]);
    assert.equal(api.game.valid(data,state),false);
    assert.deepEqual(Object.keys(api.game.options(data)),['queues','walkthrough']);
});

test('復元時はブロックが残る場合だけ終了状態を解除する', () => {
    let count = 0;
    const context = {state:{board:[0,0]},clearResult(){count++;}};
    api.game.restore(context);
    assert.equal(count,0);
    context.state.board[1] = 1;
    api.game.restore(context);
    assert.equal(count,1);
});

test('長方形のレーンを四隅まで進み、通過したマスだけを順に消す', async () => {
    let time = 0;
    const game = require('./helpers/image-game.cjs')('color-stream',{
        requestAnimationFrame(callback) { time += 16; callback(time); },
    });
    const width = 50, height = 3;
    const run = {};
    const context = {width,height,streamRun:run,active:true,elapsed:()=>time};
    const grid = {getBoundingClientRect:()=>({width:250})};
    const rays = game.streamRays(width,height);
    const board = Array(width*height).fill(1);
    for (const ammo of [200,2]) {
        const shot = {color:1,ammo};
        const move = {...game.streamLap(board,rays,shot),shot};
        const path = new Map(), hits = [];
        const runner = {dataset:{},style:{setProperty(name,value) {
            const side = runner.dataset.side;
            if (!path.has(side)) path.set(side,[]);
            path.get(side).push(value);
        }}};
        await game.animateStream(context,run,runner,grid,move,i=>hits.push(i));
        assert.deepEqual(hits,Array.from(move.frames,frame=>frame.hit).filter(i=>i>=0));
        if (ammo === 2) {
            assert.deepEqual([...path.keys()],['bottom']);
            assert.equal(runner.textContent,0);
            continue;
        }
        assert.deepEqual([...path.keys()],['bottom','right','top','left']);
        // 画面の左上が原点。辺をまたいだときも直前の終点から進むこと。
        const corners = [[0,1],[1,1],[1,0],[0,0],[0,1]];
        const coordinates = {
            bottom: x=>[x,1], right: y=>[1,y], top: x=>[x,0], left: y=>[0,y],
        };
        let previous = corners[0];
        let edge = 0;
        for (const [side,points] of path) {
            const positions = points.map(coordinates[side]);
            assert.deepEqual(positions[0],previous,side+'の始点');
            const end = corners[++edge];
            const remaining = ([x,y]) => Math.abs(end[0]-x) + Math.abs(end[1]-y);
            assert.ok(positions.length > 2);
            for (const current of positions) {
                assert.ok(remaining(current) <= remaining(previous),side+'で逆走しない');
                previous = current;
            }
            assert.deepEqual(previous,end,side+'の終点');
        }
    }
});
