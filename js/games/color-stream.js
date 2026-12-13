const streamSlots = 5;
const streamLanes = 4;

function streamRays(width,height) {
    const rays = [];
    for (let x = 0; x < width; x++) rays.push({x,y:height-1,side:'bottom',start:(height-1)*width+x,step:-width,count:height});
    for (let y = height-1; y >= 0; y--) rays.push({x:width-1,y,side:'right',start:y*width+width-1,step:-1,count:width});
    for (let x = width-1; x >= 0; x--) rays.push({x,y:0,side:'top',start:x,step:width,count:height});
    for (let y = 0; y < height; y++) rays.push({x:0,y,side:'left',start:y*width,step:1,count:width});
    return rays;
}

function streamLap(board,rays,shot) {
    const next = board.slice(), frames = [];
    let left = shot.ammo;
    for (const ray of rays) {
        if (!left) break;
        let hit = -1;
        for (let n = 0, i = ray.start; n < ray.count; n++, i += ray.step) {
            if (!next[i]) continue;
            if (next[i] === shot.color) { next[i] = 0; hit = i; left--; }
            break;
        }
        frames.push({ray,hit,left});
    }
    return {board:next,left,frames};
}

function initialStream(data) {
    return {board:data.pixels.slice(), head:Array(streamLanes).fill(0), waiting:Array(streamSlots).fill(null)};
}

function streamMove(data,state,area,index) {
    const shot = area === 'queue' ? data.queues[index]?.[state.head[index]] : state.waiting[index];
    if (!shot) return null;
    const lap = streamLap(state.board,data.rays,shot);
    const next = {board:lap.board,head:state.head.slice(),waiting:state.waiting.slice()};
    if (area === 'queue') next.head[index]++;
    else next.waiting[index] = null;
    const returnSlot = lap.left ? next.waiting.indexOf(null) : -1;
    if (lap.left && returnSlot < 0) return {blocked:true};
    if (lap.left) next.waiting[returnSlot] = {...shot,ammo:lap.left};
    return {next,frames:lap.frames,shot,returnSlot};
}

function streamCanProgress(data,state) {
    for (const shot of state.waiting) {
        if (shot && streamLap(state.board,data.rays,shot).left < shot.ammo) return true;
    }
    const free = state.waiting.filter(shot => !shot).length;
    return data.queues.some((queue,i) => queue.slice(state.head[i],state.head[i]+free+1).some((shot,step) => {
        const left = streamLap(state.board,data.rays,shot).left;
        return left === 0 || (left < shot.ammo && step < free);
    }));
}

function generateStream(pixels,rays,random = Math.random) {
    const queues = Array.from({length:streamLanes},()=>[]);
    const walkthrough = [];
    const data = {pixels,rays,queues};
    let state = initialStream(data);
    const unassigned = new Map();
    for (const color of pixels) if (color) unassigned.set(color,(unassigned.get(color) ?? 0)+1);
    const pick = items => items[Math.floor(random()*items.length)];
    const offsets = new Uint16Array(rays.length);
    let previousColor, previousAmmo;
    while (state.board.some(Boolean)) {
        const {board,waiting} = state;
        // ブロックは移動しないので、各方向で空になった手前のマスは次回から飛ばせる。
        const visible = new Set();
        rays.forEach(({start,step,count},i) => {
            while (offsets[i] < count && !board[start+step*offsets[i]]) offsets[i]++;
            if (offsets[i] < count) visible.add(board[start+step*offsets[i]]);
        });
        if (visible.size > 1 && random() < .75) visible.delete(previousColor);
        const color = pick([...visible]);
        previousColor = color;
        const slot = waiting.findIndex(shot=>shot?.color === color);
        if (slot >= 0) {
            // 再出発した駒は元の枠とは限らず、左端の空き枠に戻る。
            walkthrough.push(['waiting',slot]);
            state = streamMove(data,state,'waiting',slot).next;
            continue;
        }
        const available = unassigned.get(color);
        let ammo = Math.min(available,4+Math.floor(random()*9));
        if (ammo === previousAmmo && ammo < available) ammo += ammo === 12 ? -1 : 1;
        // 解法では待機を2枠までに抑え、別の手順を試せる余裕を残す。
        if (waiting.filter(Boolean).length >= 2) {
            ammo -= streamLap(board,rays,{color,ammo}).left;
        }
        unassigned.set(color,available-ammo);
        previousAmmo = ammo;
        const shortest = Math.min(...queues.map(queue=>queue.length));
        const lane = pick(queues.map((_,i)=>i).filter(i=>queues[i].length === shortest));
        queues[lane].push({color,ammo});
        walkthrough.push(['queue',lane]);
        state = streamMove(data,state,'queue',lane).next;
    }
    return {queues,walkthrough};
}

function prepareStream(pixels,width,height,options) {
    const rays = streamRays(width,height);
    const {queues,walkthrough} = options ?? generateStream(pixels,rays);
    const colors = new Set(pixels.filter(Boolean));
    if (!Array.isArray(queues) || queues.length !== streamLanes || queues.some(queue => !Array.isArray(queue) ||
        queue.length > pixels.length || queue.some(shot => !validStreamShot(shot,colors,pixels.length))) ||
        !Array.isArray(walkthrough) || walkthrough.length > pixels.length*2+1) throw Error('発射体のデータが不正です。');
    const data = {rays,queues,walkthrough,pixels};
    let state = initialStream(data);
    for (const action of walkthrough) {
        if (!Array.isArray(action) || !['queue','waiting'].includes(action[0]) || !Number.isInteger(action[1]) || action[1]<0) {
            throw Error('手順データが不正です。');
        }
        const move = streamMove(data,state,...action);
        if (!move?.next) throw Error('手順データが不正です。');
        state = move.next;
    }
    if (state.board.some(Boolean)) throw Error('この問題には最後まで解ける手順がありません。');
    // 待機枠と履歴も、消去前の盤面にあった色で検査する。
    return {rays,queues,walkthrough,shotColors:colors};
}

function validStreamShot(shot,colors,length) {
    return Boolean(shot && colors.has(shot.color) && Number.isInteger(shot.ammo) && shot.ammo > 0 && shot.ammo <= length);
}

function validStreamState(data,state) {
    const valid = snapshot => Array.isArray(snapshot?.board) && snapshot.board.length === data.pixels.length &&
        snapshot.board.every((color,i) => color === 0 || color === data.pixels[i]) &&
        Array.isArray(snapshot.head) && snapshot.head.length === streamLanes &&
        snapshot.head.every((count,i) => Number.isInteger(count) && count >= 0 && count <= data.queues[i].length) &&
        Array.isArray(snapshot.waiting) && snapshot.waiting.length === streamSlots &&
        snapshot.waiting.every(shot => shot === null || validStreamShot(shot,data.shotColors,data.pixels.length));
    return valid(state) && Array.isArray(state.history) && state.history.length <= 30 && state.history.every(valid);
}

function streamFeedback(move) {
    if (move.returnSlot < 0) return '使い切りました';
    const left = move.next.waiting[move.returnSlot].ammo;
    return left === move.shot.ammo ? '手前の別の色に遮られました' : '残り' + left + 'で戻りました';
}

// 盤面と同じ時計で進める。停止中は移動も命中の演出も進めない。
function streamImpact(context,grid,cell,hit,side,shot) {
    const dot = document.createElement('span');
    dot.className = 'stream-dot';
    dot.setAttribute('aria-hidden','true');
    gameColor(dot,context.problem,shot.color);
    grid.append(dot);
    const x = (hit%context.width+.5)/context.width*100;
    const y = (Math.floor(hit/context.width)+.5)/context.height*100;
    const startX = side === 'left' ? 0 : side === 'right' ? 100 : x;
    const startY = side === 'top' ? 0 : side === 'bottom' ? 100 : y;
    return progress => {
        const travel = Math.min(1,progress*2);
        if (travel < 1) {
            const offset = 15*(1-travel);
            const dx = side === 'left' ? -offset : side === 'right' ? offset : 0;
            const dy = side === 'top' ? -offset : side === 'bottom' ? offset : 0;
            dot.style.left = 'calc('+(startX+(x-startX)*travel)+'% + '+dx+'px)';
            dot.style.top = 'calc('+(startY+(y-startY)*travel)+'% + '+dy+'px)';
        } else {
            dot.remove();
            cell.style.transform = 'scale(' + (2-2*progress) + ')';
        }
    };
}

async function animateStream(context,run,runner,grid,move,onHit,speed = 1) {
    const {width,height} = context;
    // マスを距離の単位にする。盤面からレーン中心までの15pxも両端に含める。
    const margin = 15 * width / grid.getBoundingClientRect().width;
    const perimeter = 2*(width+height) + 8*margin;
    const msPerCell = Math.min(95,1300/perimeter)/speed;
    const impacts = [];
    function advanceImpacts(now) {
        let finished = 0;
        for (const {start,draw} of impacts) {
            const progress = Math.min(1,(now-start)*speed/150);
            draw(progress);
            if (progress === 1) finished++;
        }
        if (finished) impacts.splice(0,finished);
    }
    let index = 0;
    runner.textContent = move.shot.ammo;
    runner.hidden = false;
    lap: for (const side of ['bottom','right','top','left']) {
        runner.dataset.side = side;
        // 画面座標は右と下が正。右辺は上へ、上辺は左へ進む。
        const reverse = side === 'right' || side === 'top';
        const length = (side === 'bottom' || side === 'top' ? width : height) + 2*margin;
        let nextCenter = margin + .5;
        let distance = 0;
        let previous = context.elapsed();
        for (;;) {
            const progress = distance / length;
            runner.style.setProperty('--progress',reverse ? 1-progress : progress);
            // 辺の終点を必ず1フレーム描いてから、次の辺へ向きを変える。
            await new Promise(requestAnimationFrame);
            if (context.streamRun !== run) return;
            if (!context.active) continue;
            const now = context.elapsed();
            advanceImpacts(now);
            if (distance === length) break;
            distance = Math.min(length,distance + Math.min(now-previous,32)/msPerCell);
            previous = now;
            // 大きな盤面では、1フレームで通過した複数マスを順に反映する。
            while (distance >= nextCenter && move.frames[index]?.ray.side === side) {
                const {hit,left} = move.frames[index++];
                nextCenter++;
                if (hit < 0) continue;
                const draw = onHit(hit,side,move.shot);
                draw(0);
                impacts.push({start:now,draw});
                runner.textContent = left;
                if (!left) {
                    runner.hidden = true;
                    break lap;
                }
            }
        }
    }
    while (impacts.length) {
        await new Promise(requestAnimationFrame);
        if (context.streamRun !== run) return;
        if (context.active) advanceImpacts(context.elapsed());
    }
}

function renderStream(context) {
    const {state,body} = context;
    const showSymbols = boardSetting('showSymbols');
    const {grid,cells} = gameBoard(context,'色ブロックの盤面');
    grid.classList.add('stream-grid');
    if (Math.max(context.width,context.height) > 32) grid.classList.add('stream-many-cells');
    // 縮小して格子を省く場合も、白に近いブロックは背景と区別する。
    const pale = context.problem.palette.map(rgb => rgb?.every(value => value >= 235));
    cells.forEach((cell,i) => {
        const color = state.board[i];
        cell.tabIndex = -1;
        setGameCell(cell,context,i,color);
        cell.classList.toggle('stream-blank',!color);
        cell.classList.toggle('stream-pale',Boolean(color && pale[color]));
    });
    grid.onkeydown = null;
    const stage = document.createElement('div');
    stage.className = 'stream-stage';
    stage.style.setProperty('--columns',context.width);
    stage.style.setProperty('--rows',context.height);
    const runner = document.createElement('span');
    runner.className = 'stream-runner';
    runner.hidden = true;
    runner.setAttribute('aria-hidden','true');
    const start = document.createElement('span');
    start.className = 'stream-start';
    start.textContent = '出発';
    start.setAttribute('aria-hidden','true');
    const finish = document.createElement('span');
    finish.className = 'stream-finish';
    finish.setAttribute('aria-hidden','true');
    stage.append(grid,start,finish);
    for (const side of ['bottom','right','top','left']) {
        const direction = document.createElement('span');
        direction.className = 'stream-direction stream-direction-' + side;
        direction.setAttribute('aria-hidden','true');
        stage.append(direction);
    }
    stage.append(runner);

    const selection = document.createElement('div');
    selection.className = 'stream-selection';
    const inputs = [];
    const launch = async (area,index) => {
        if (context.streamRun || !state.board.some(Boolean)) return;
        const move = streamMove(context,state,area,index);
        if (move?.blocked) return context.message('待機枠がいっぱいです。弾を使い切る発射体か、待機中の発射体を選んでください。');
        if (!move) return;
        const run = {};
        context.streamRun = run;
        selection.querySelector('.stream-feedback').textContent = '';
        selection.querySelector('.stream-returned')?.classList.remove('stream-returned');
        context.advanceClock(false);
        inputs.forEach(button => { button.setAttribute('aria-disabled','true'); });
        context.message('');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        gameColor(runner,context.problem,move.shot.color);
        if (!reduced) {
            const onHit = (hit,side,shot) => streamImpact(context,grid,cells[hit],hit,side,shot);
            await animateStream(context,run,runner,grid,move,onHit,boardSetting('streamFast') ? 2 : 1);
            if (context.streamRun !== run) return;
        }
        // 旧セーブの形式を保ち、取り消し用の盤面は蓄積しない。
        state.history = [];
        Object.assign(state,move.next);
        context.streamRun = null;
        const solved = !state.board.some(Boolean);
        if (solved) context.advanceClock(true);
        if (!solved && !streamCanProgress(context,state)) {
            context.message('進める手がありません。メニューから「最初からやり直す」を選んでください。');
        }
        context.update();
        if (solved) context.complete('クリア！',[gamePicture(context)]);
        else {
            body.querySelector('.stream-feedback').textContent = streamFeedback(move);
            if (move.returnSlot >= 0) {
                body.querySelector('[data-focus="waiting-'+move.returnSlot+'"]').classList.add('stream-returned');
            }
        }
    };
    function row(label,area,shots) {
        const heading = document.createElement('p');
        heading.textContent = label;
        if (area === 'waiting') {
            heading.className = 'stream-waiting-label';
            const feedback = document.createElement('span');
            feedback.className = 'stream-feedback';
            feedback.setAttribute('role','status');
            heading.append(feedback);
        }
        const group = document.createElement('div');
        group.className = 'extra-tray stream-controls stream-controls-' + area;
        group.setAttribute('role','group');
        group.setAttribute('aria-label',label);
        const buttons = shots.map((shot,i) => {
            const button = gameButton('', () => launch(area,i));
            button.dataset.focus = area+'-'+i;
            button.setAttribute('aria-disabled', String(!shot || !state.board.some(Boolean)));
            const column = document.createElement('div');
            column.className = 'stream-column';
            column.append(button);
            const visible = area === 'queue' ? context.queues[i].slice(state.head[i],state.head[i]+3) : [shot];
            const labels = [];
            visible.forEach((item,depth) => {
                if (!item) return;
                const token = depth === 0 ? button : document.createElement('span');
                token.textContent = showSymbols ? item.color + ' · ' + item.ammo : item.ammo;
                gameColor(token,context.problem,item.color);
                labels.push(['','次は','その次は'][depth] + '色' + item.color + '、残り' + item.ammo);
                if (depth > 0) {
                    token.className = 'stream-next';
                    token.setAttribute('aria-hidden','true');
                    column.append(token);
                }
            });
            button.setAttribute('aria-label',(i+1)+'番 ' + (labels.join('、') || '空'));
            group.append(column);
            inputs.push(button);
            return button;
        });
        setupGameArrows(group,buttons,shots.length);
        selection.append(heading,group);
    }
    row('待機枠','waiting',state.waiting);
    row('出発待ち','queue',context.queues.map((queue,i) => queue[state.head[i]]));
    const viewport = document.createElement('div');
    viewport.className = 'extra-board-window stream-viewport';
    viewport.append(stage);
    if (Math.max(context.width,context.height) > 24) {
        const zoom = gameButton('',() => {
            context.streamDetail = !context.streamDetail;
            updateZoom();
        });
        zoom.dataset.focus = 'stream-zoom';
        function updateZoom() {
            viewport.classList.toggle('stream-detail',Boolean(context.streamDetail));
            zoom.textContent = context.streamDetail ? '全体表示' : '盤面を拡大';
        }
        updateZoom();
        selection.append(zoom);
    }
    body.append(viewport,selection);
}

imageGames.set('color-stream',{
    name:'流れる色のパズル',
    resultActions:true,
    streamSpeed:true,
    reusePreview:true,
    colors:10,
    howTo:[
        '出発待ちの各列は上から順に最大3個表示します。一番上の大きなボタンか待機枠を押すと出発します。',
        '数字は残りの弾数です。色の記号を表示したときは、左が色の番号、右が弾数です。',
        '左下の赤い矢印から右に進み、右辺、上辺、左辺の順に回って市松模様の印に戻ります。',
        '発射体は正面の一番手前にあるブロックが同じ色なら、弾を1つ使って消します。',
        '弾が残ると待機枠に戻ります。そこからもう一度送り出せます。',
        '設定で「2倍速」を選ぶと、次の出発から移動と消去が速くなります。',
        'すべてのブロックを消すとクリアです。手詰まりになったらメニューから「最初からやり直す」を選びます。',
    ],
    cleanup:context => { context.streamRun = null; },
    // 色のメダルの自作サンプル。
    sample:() => sampleImage([
        '0022222200',
        '0222222220',
        '2222222222',
        '2221111222',
        '2221441222',
        '2221441222',
        '2221111222',
        '2222222222',
        '0222222220',
        '0022222200',
    ]),
    sampleOptions() {
        // 赤と黄を待機させ、青を消してから内側の色を使う。
        return {
            queues:[
                [{color:1,ammo:4},{color:2,ammo:12},{color:2,ammo:5}],
                [{color:2,ammo:10},{color:1,ammo:8},{color:2,ammo:11}],
                [{color:3,ammo:4},{color:2,ammo:7},{color:2,ammo:12}],
                [{color:2,ammo:6},{color:2,ammo:9}],
            ],
            walkthrough:[
                ['queue',0],['queue',2],['queue',1],['queue',3],['queue',0],['queue',2],['queue',3],
                ['queue',1],['queue',1],['queue',0],['queue',2],['waiting',0],['waiting',1],['waiting',2],['waiting',3],
            ],
        };
    },
    prepare:prepareStream,
    initial:context => ({...initialStream(context),history:[]}),
    options:context => ({queues:context.queues,walkthrough:context.walkthrough}),
    valid:validStreamState,
    restore(context) {
        // 旧版でクリアを取り消した保存には、終了済みの時計が残っている。
        if (context.state.board.some(Boolean)) context.clearResult();
    },
    render:renderStream,
    result:context => context.state.board.some(Boolean) ? null : ['クリア！',[gamePicture(context)]],
});
