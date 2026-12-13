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
    assert.equal(state.waiting[0]?.ammo,4);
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
        await game.animateStream(context,run,[runner],grid,[move],i=>progress=>{ if (progress === 0) hits.push(i); });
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

test('同じ多色盤面から異なる色順・弾数・列順を作り、待機中の再出発を含めて解ける', () => {
    let seed = 42;
    const random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 2**32;
    const pixels = Array.from({length:100},()=>1+Math.floor(random()*10));
    const rays = api.streamRays(10,10);
    const orders = new Set(), lanes = new Set(), counts = new Set();
    let movedSlot = false;
    for (let n=0;n<40;n++) {
        const options = api.generateStream(pixels,rays,random);
        const data = {...api.prepareStream(pixels,10,10,options),pixels};
        orders.add(data.queues.map(queue=>queue[0].color).join(','));
        lanes.add(JSON.stringify(data.walkthrough.slice(0,4)));
        const lengths = data.queues.map(queue=>queue.length);
        assert.ok(Math.max(...lengths)-Math.min(...lengths)<=1);
        for (const shot of data.queues.flat()) {
            counts.add(shot.ammo);
            assert.ok(shot.ammo>=1 && shot.ammo<=12);
        }
        let state = api.initialStream(data);
        for (const [area,i] of data.walkthrough) {
            const move = api.streamMove(data,state,area,i);
            assert.ok(move.frames.some(frame=>frame.hit>=0));
            state = move.next;
            if (area==='waiting' && i===1 && state.waiting[0]?.color===move.shot.color) movedSlot = true;
            assert.ok(state.waiting.filter(Boolean).length<=2);
        }
        assert.ok(state.board.every(color=>!color));
        assert.ok(state.waiting.every(shot=>!shot));
    }
    assert.ok(movedSlot);
    assert.ok(orders.size>1 && lanes.size>1 && counts.size>1);
});

test('単色・囲み・細長い盤面・上限で色別の弾数を過不足なく配る', () => {
    for (const [width,height] of [[1,1],[1,100],[100,1],[12,12],[100,100]]) {
        const pixels = Array.from({length:width*height},(_,i)=>{
            const x=i%width, y=Math.floor(i/width);
            return 1+Math.min(x,y,width-1-x,height-1-y)%10;
        });
        const options = api.generateStream(pixels,api.streamRays(width,height),()=>.5);
        const data = api.prepareStream(pixels,width,height,options);
        for (const color of new Set(pixels)) {
            const ammo = data.queues.flat().filter(s=>s.color===color).reduce((n,s)=>n+s.ammo,0);
            assert.equal(ammo,pixels.filter(c=>c===color).length);
        }
        if (width*height>=100) assert.ok(new Set(data.queues.flat().map(s=>s.ammo)).size>1);
    }
});

test('共有した列・残数・解法は新規抽選せずに復元する', async () => {
    const data = api.buildGameProblem(api.game,api.game.sample());
    const options = api.game.options(data);
    const link = await api.gameShareURL('https://example.org/image-games.html','color-stream',data.problem,options);
    const shared = await api.decodePuzzleShare(new URL(link).hash,'#game=');
    const restored = api.buildGameProblem(api.game,shared.problem,shared.options);
    assert.deepEqual(api.game.options(restored),options);
});

test('遮られた手、残数あり、使い切りを区別し、実際の帰着枠を示す', () => {
    const data = api.buildGameProblem(api.game,api.game.sample(),api.game.sampleOptions());
    let state = api.game.initial(data);
    const play = i => {
        const move = api.streamMove(data,state,'queue',i);
        state = move.next;
        return move;
    };
    assert.match(api.streamFeedback(play(0)),/遮られ/);
    assert.equal(play(2).returnSlot,1);
    assert.equal(api.streamFeedback(play(1)),'使い切りました');
    for (const i of [3,0,2,3]) play(i);
    const partial = play(1);
    assert.equal(partial.returnSlot,2);
    assert.equal(api.streamFeedback(partial),'残り1で戻りました');
});

test('2倍速でも通常と同じ順番で消去を完了し、停止中は演出を進めない', async () => {
    const play = async speed => {
        let time = 0, ticks = 0;
        const run = {}, context = {width:10,height:10,streamRun:run,active:true,elapsed:()=>time};
        const game = require('./helpers/image-game.cjs')('color-stream',{
            requestAnimationFrame(callback) {
                ticks++;
                context.active = ticks < 4 || ticks > 9;
                if (context.active) time += 16;
                callback(time);
            },
        });
        const data = game.buildGameProblem(game.game,game.game.sample(),game.game.sampleOptions());
        const move = game.streamMove(data,game.game.initial(data),'queue',1);
        const runner = {dataset:{},style:{setProperty(){}}};
        const grid = {getBoundingClientRect:()=>({width:300})};
        const hits = [];
        await game.animateStream(context,run,[runner],grid,[move],i=>progress=>{
            assert.ok(context.active);
            if (progress===1) hits.push(i);
        },speed);
        assert.equal(runner.textContent,0);
        return {time,hits};
    };
    const normal = await play(1), fast = await play(2);
    assert.equal(normal.hits.length,10);
    assert.deepEqual(fast.hits,normal.hits);
    assert.ok(fast.time < normal.time*.65);
});

test('同時出発は上限を守り、最後の空き枠を二重に予約しない', () => {
    const data = api.buildGameProblem(api.game,api.game.sample(),api.game.sampleOptions());
    const state = api.game.initial(data);
    const pair = [['queue',0],['queue',2]];
    assert.equal(api.streamBatch(data,state,pair,1),null);
    assert.equal(api.streamBatch(data,state,[...pair,['queue',1]],2),null);
    state.waiting.fill({color:1,ammo:4},0,4);
    const original = JSON.stringify(state);
    assert.equal(api.streamBatch(data,state,pair,2).blocked,true);
    assert.equal(JSON.stringify(state),original);
    const batch = api.streamBatch(data,state,[['queue',0],['queue',1]],2);
    assert.equal(batch.moves[0].returnSlot,4);
    assert.equal(batch.moves[1].returnSlot,-1);
    assert.equal(batch.next.waiting.filter(Boolean).length,5);
    const full = batch.next;
    assert.equal(api.streamBatch(data,full,[['queue',2],['queue',3]],2).blocked,true);
    const again = api.streamBatch(data,full,[['waiting',2],['queue',3]],2);
    assert.equal(again.moves[0].returnSlot,2);
    assert.equal(again.moves[1].returnSlot,-1);
});

test('同じ時刻に右と下から狙ったマスは先に出た駒だけが消す', () => {
    const data = {
        pixels:[2,2,1,2,2,2,2,1,1,1],rays:api.streamRays(2,5),
        queues:[[{color:1,ammo:3}],[{color:1,ammo:1}],[],[]],
    };
    const state = api.game.initial(data);
    const {moves,next} = api.streamBatch(data,state,[['queue',0],['queue',1]],2);
    assert.equal(moves[0].frames[3].hit,7);
    assert.equal(moves[1].frames[1].hit,-1);
    const hits = moves.flatMap(move=>move.frames.map(frame=>frame.hit)).filter(i=>i>=0);
    assert.deepEqual(Array.from(hits),[8,9,7,2]);
    assert.equal(next.board.filter(Boolean).length,6);
});

test('3個ずつの出発でサンプルを解き、各回の保存と残弾を検証できる', () => {
    const data = api.buildGameProblem(api.game,api.game.sample(),api.game.sampleOptions());
    let state = api.game.initial(data);
    for (const group of [[1,3,2],[4,1,3],[4,2],[2,1,3],[-1,-2,-3]]) {
        const actions = group.map(i=>[i>0?'queue':'waiting',Math.abs(i)-1]);
        const {moves,next} = api.streamBatch(data,state,actions,3);
        const used = moves.reduce((n,m)=>n+m.shot.ammo-m.left,0);
        assert.equal(state.board.filter(Boolean).length-next.board.filter(Boolean).length,used);
        state = JSON.parse(JSON.stringify({...next,history:[]}));
        assert.ok(api.game.valid(data,state));
    }
    assert.ok(state.board.every(color=>!color));
    assert.ok(state.waiting.every(shot=>!shot));
});

test('最後の1マスに対して余分な弾を消費しない', () => {
    const data = {pixels:[1],rays:api.streamRays(1,1),queues:[[{color:1,ammo:1}],[{color:1,ammo:1}],[],[]]};
    const {moves,next} = api.streamBatch(data,api.game.initial(data),[['queue',0],['queue',1]],2);
    assert.equal(next.board[0],0);
    assert.equal(moves[0].left,0);
    assert.equal(moves[1].left,1);
    assert.equal(next.waiting[0].ammo,1);
});
