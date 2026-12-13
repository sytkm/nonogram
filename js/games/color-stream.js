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

function streamHit(board,ray,color) {
    for (let n = 0, i = ray.start; n < ray.count; n++, i += ray.step) {
        if (!board[i]) continue;
        if (board[i] !== color) break;
        board[i] = 0;
        return i;
    }
    return -1;
}

function streamLap(board,rays,shot) {
    const next = board.slice(), frames = [];
    let left = shot.ammo;
    for (const ray of rays) {
        if (!left) break;
        const hit = streamHit(next,ray,shot.color);
        if (hit >= 0) left--;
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

// 角の1歩は射線なし。出発時の帰着予測と実際の進行で同じ順序を使う。
function streamPath(rays) {
    const path = [];
    for (const ray of rays) {
        if (path.at(-1)?.side !== ray.side) path.push(null);
        path.push(ray);
    }
    return path;
}

function streamStep(path,board,flying,onHit,onFinish) {
    // 同じ歩なら出発順。後続は先行する駒の消去後の盤面を見る。
    for (const move of flying) {
        const ray = path[++move.step];
        if (ray) {
            const hit = streamHit(board,ray,move.shot.color);
            if (hit >= 0) {
                move.left--;
                onHit?.(hit,ray.side,move.shot);
            }
        }
        if (!move.left || move.step === path.length) onFinish?.(move);
    }
    return flying.filter(move=>move.left && move.step < path.length);
}

function streamFits(path,board,flying,free) {
    if (free >= flying.length) return true;
    const copy = board.slice();
    let pending = flying.map(move=>({...move}));
    while (pending.length && free >= 0) {
        pending = streamStep(path,copy,pending,null,move=>{ if (move.left) free--; });
    }
    return free >= 0;
}

function launchStream(data,state,area,index,limit) {
    const flying = state.flying ?? [];
    if (flying.length >= limit || !state.board.some(Boolean)) return null;
    const shot = area === 'queue' ? data.queues[index]?.[state.head[index]] : state.waiting[index];
    if (!shot) return null;
    const move = {shot,left:shot.ammo,step:0};
    const free = state.waiting.filter(item=>!item).length + (area === 'waiting' ? 1 : 0);
    // 追加で先行する駒の残弾も変わり得るので、全員が戻れる場合だけ受け付ける。
    if (!streamFits(data.path,state.board,[...flying,move],free)) return {blocked:true};
    if (area === 'queue') state.head[index]++;
    else state.waiting[index] = null;
    state.history = [];
    state.flying = [...flying,move];
    return move;
}

function advanceStream(path,state,onHit,onFinish) {
    state.flying = streamStep(path,state.board,state.flying,onHit,move=>{
        const returnSlot = move.left ? state.waiting.indexOf(null) : -1;
        if (move.left) state.waiting[returnSlot] = {...move.shot,ammo:move.left};
        onFinish?.(move,returnSlot);
    });
    if (!state.flying.length) delete state.flying;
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
    return {rays,path:streamPath(rays),queues,walkthrough,shotColors:colors};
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
    if (!valid(state) || !Array.isArray(state.history) || state.history.length > 30 || !state.history.every(valid)) return false;
    if (state.flying === undefined) return true;
    return Array.isArray(state.flying) && state.flying.length > 0 && state.flying.length <= 3 &&
        state.flying.every(move=>validStreamShot(move?.shot,data.shotColors,data.pixels.length) &&
            Number.isInteger(move.left) && move.left > 0 && move.left <= move.shot.ammo &&
            Number.isInteger(move.step) && move.step >= 0 && move.step < data.path.length) &&
        streamFits(data.path,state.board,state.flying,state.waiting.filter(item=>!item).length);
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

function drawStreamRunner(context,runner,position,margin) {
    // 各辺の両端の1歩はレーンから最初のマスの中心まで。
    for (const side of ['bottom','right','top','left']) {
        const count = side === 'bottom' || side === 'top' ? context.width : context.height;
        if (position > count+1) {
            position -= count+1;
            continue;
        }
        const edge = margin+.5;
        const offset = position < 1 ? position*edge :
            position > count ? edge+count-1+(position-count)*edge : edge+position-1;
        const progress = position === count+1 ? 1 : offset/(count+2*margin);
        runner.dataset.side = side;
        runner.style.setProperty('--progress',side === 'right' || side === 'top' ? 1-progress : progress);
        if (position < count+1) break;
        position = 0;
    }
}

function startStream(context,view) {
    const {state,path} = context;
    const {grid,cells,stage} = view;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const runners = new Map(), impacts = [];
    let fraction = 0, previous = context.elapsed();
    const margin = 15 * context.width / grid.getBoundingClientRect().width;
    const msPerStep = Math.min(95,1300/path.length);
    const run = {refresh};
    context.streamRun = run;

    function refresh() {
        for (const move of state.flying ?? []) {
            if (reduced || runners.has(move)) continue;
            const runner = document.createElement('span');
            runner.className = 'stream-runner';
            runner.setAttribute('aria-hidden','true');
            gameColor(runner,context.problem,move.shot.color);
            runner.textContent = move.left;
            drawStreamRunner(context,runner,move.step,margin);
            // 同じ歩で連打した駒は少しずらし、後ろの駒の色も見せる。
            const overlap = [...runners.keys()].filter(other=>other.step === move.step).length;
            if (overlap) runner.style.translate = -overlap*5+'px '+(-overlap*5)+'px';
            stage.append(runner);
            runners.set(move,runner);
        }
        view.update();
    }
    function clearCell(cell,hit) {
        setGameCell(cell,context,hit,0);
        cell.style.transform = '';
        cell.classList.remove('stream-pale');
        cell.classList.add('stream-blank');
    }
    function hitCell(hit,side,shot) {
        if (reduced) return clearCell(cells[hit],hit);
        const draw = streamImpact(context,grid,cells[hit],hit,side,shot);
        draw(0);
        impacts.push({draw,hit,age:0});
    }
    function tick() {
        if (context.streamRun !== run) return;
        if (!context.active) return requestAnimationFrame(tick);
        const now = context.elapsed();
        const delta = Math.min(now-previous,32)*(boardSetting('streamFast') ? 2 : 1);
        previous = now;
        for (let i=impacts.length-1; i>=0; i--) {
            const effect = impacts[i];
            effect.age += delta;
            effect.draw(Math.min(1,effect.age/150));
            if (effect.age >= 150) {
                clearCell(cells[effect.hit],effect.hit);
                impacts.splice(i,1);
            }
        }
        let finished = false;
        const finish = (move,slot) => {
            const runner = runners.get(move);
            if (runner && move.left) {
                drawStreamRunner(context,runner,path.length,margin);
                requestAnimationFrame(()=>runner.remove());
            } else runner?.remove();
            runners.delete(move);
            view.feedback = streamFeedback({shot:move.shot,returnSlot:slot,next:state});
            view.returnSlot = slot;
            finished = true;
        };
        // 角では全員の時計を揃え、折り返し地点を必ず1フレーム描く。
        const instant = reduced && context.streamLimit === 1;
        fraction += instant ? path.length : delta/msPerStep;
        while (state.flying && fraction >= 1) {
            advanceStream(path,state,hitCell,finish);
            fraction--;
            if (!instant && state.flying?.some(move=>!path[move.step])) {
                fraction = 0;
                break;
            }
        }
        if (!state.flying) fraction = 0;
        for (const [move,runner] of runners) {
            if (runner.textContent !== String(move.left)) runner.textContent = move.left;
            drawStreamRunner(context,runner,move.step+fraction,margin);
        }
        if (state.flying || impacts.length) {
            if (finished) {
                view.update();
                context.update({render:false});
            }
            return requestAnimationFrame(tick);
        }
        context.streamRun = null;
        const solved = !state.board.some(Boolean);
        if (solved) context.advanceClock(true);
        else if (!streamCanProgress(context,state)) {
            context.message('進める手がありません。メニューから「最初からやり直す」を選んでください。');
        }
        view.update();
        context.update({render:view.showSymbols !== boardSetting('showSymbols')});
        if (solved) context.complete('クリア！',[gamePicture(context)]);
    }
    refresh();
    if (reduced && context.streamLimit === 1) tick();
    else requestAnimationFrame(tick);
}

function renderStream(context) {
    const {state,body} = context;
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
    const viewport = document.createElement('div');
    viewport.className = 'extra-board-window stream-viewport';
    viewport.append(stage);
    const view = {viewport,stage,grid,cells,showSymbols:boardSetting('showSymbols')};
    body.append(viewport,streamControls(context,view));
    if (state.flying) startStream(context,view);
}

function streamControls(context,view) {
    const {state} = context;
    const {viewport,showSymbols} = view;
    const selection = document.createElement('div');
    selection.className = 'stream-selection';
    const feedback = document.createElement('span');
    feedback.className = 'stream-feedback';
    feedback.setAttribute('role','status');
    const rows = [];
    function launch(area,index) {
        if (!context.active) return;
        const move = launchStream(context,state,area,index,context.streamLimit ?? 3);
        if (move?.blocked) return context.message('待機枠が足りません。弾を使い切る駒か待機中の駒を選んでください。');
        if (!move) return;
        context.message('');
        view.feedback = '';
        view.returnSlot = -1;
        context.advanceClock(false);
        context.update({render:false});
        if (context.streamRun) context.streamRun.refresh();
        else startStream(context,view);
    }
    function row(label,area,count) {
        const heading = document.createElement('p');
        heading.textContent = label;
        if (area === 'waiting') {
            heading.className = 'stream-waiting-label';
            heading.append(feedback);
        }
        const group = document.createElement('div');
        group.className = 'extra-tray stream-controls stream-controls-' + area;
        group.setAttribute('role','group');
        group.setAttribute('aria-label',label);
        const buttons = Array.from({length:count},(_,i) => {
            const button = gameButton('', () => launch(area,i));
            button.dataset.focus = area+'-'+i;
            const column = document.createElement('div');
            column.className = 'stream-column';
            column.append(button);
            group.append(column);
            rows.push({button,column,area,i});
            return button;
        });
        setupGameArrows(group,buttons,count);
        selection.append(heading,group);
    }
    row('待機枠','waiting',streamSlots);
    row('出発待ち','queue',streamLanes);
    // ボタンは残し、帰着とタップが重なってもフォーカスや入力を失わないようにする。
    view.update = () => {
        const count = state.flying?.length ?? 0;
        const limit = context.streamLimit ?? 3;
        const disabled = count >= limit || !state.board.some(Boolean);
        const status = count ? '移動中 '+count+'/'+limit : '';
        const note = count && view.feedback === '手前の別の色に遮られました' ? '命中なし' : view.feedback;
        feedback.textContent = [status,note].filter(Boolean).join('　') || '同時に'+limit+'個まで';
        for (const {button,column,area,i} of rows) {
            const visible = area === 'queue' ? context.queues[i].slice(state.head[i],state.head[i]+3) : [state.waiting[i]];
            button.setAttribute('aria-disabled',String(disabled || !visible[0]));
            button.classList.toggle('stream-returned',area === 'waiting' && i === view.returnSlot);
            button.textContent = '';
            while (column.lastChild !== button) column.lastChild.remove();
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
        }
    };
    view.update();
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
    return selection;
}

imageGames.set('color-stream',{
    name:'流れる色のパズル',
    resultActions:true,
    streamSpeed:true,
    reusePreview:true,
    colors:10,
    howTo:[
        '出発待ちの各列は上から順に最大3個表示します。一番上の大きなボタンか待機枠を押すと出発します。',
        '押した駒はすぐに出発します。移動中でも上限まで続けて出せます。弾を使い切るか戻ると、次の駒を出せます。同じマスを同時に狙うと先に出た駒が優先です。',
        '数字は残りの弾数です。色の記号を表示したときは、左が色の番号、右が弾数です。',
        '左下の赤い矢印から右に進み、右辺、上辺、左辺の順に回って市松模様の印に戻ります。',
        '発射体は正面の一番手前にあるブロックが同じ色なら、弾を1つ使って消します。',
        '弾が残ると待機枠に戻ります。そこからもう一度送り出せます。',
        '設定で「2倍速」を選ぶと、移動と消去が速くなります。',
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
