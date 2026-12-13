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

// 比較試作。各辺の角も1歩と数え、画面サイズや描画速度に依存しない間隔で出す。
function streamBatch(data,state,actions,limit) {
    if (!actions.length || actions.length > limit || actions.length > 3) return null;
    if (actions.length === 1) {
        const move = streamMove(data,state,...actions[0]);
        if (!move?.next) return move;
        return {moves:[move],next:move.next};
    }
    const {board,head,waiting} = state;
    const next = {board:board.slice(),head:head.slice(),waiting:waiting.slice()};
    const gap = Math.ceil((data.rays.length+4)/8);
    const moves = [];
    for (const [area,index] of actions) {
        const shot = area === 'queue' ? data.queues[index]?.[next.head[index]] : next.waiting[index];
        if (!shot) return null;
        if (area === 'queue') next.head[index]++;
        else next.waiting[index] = null;
        moves.push({shot,frames:[],left:shot.ammo,delay:moves.length*gap});
    }
    // 同じ時刻なら選択順。先行する駒が消した後の盤面で次の射線を判定する。
    const path = [];
    for (const ray of data.rays) {
        if (path.at(-1)?.side !== ray.side) path.push(null);
        path.push(ray);
    }
    for (let tick=0; tick<path.length+moves.at(-1).delay; tick++) {
        for (const move of moves) {
            const ray = path[tick-move.delay];
            if (!ray || !move.left) continue;
            const hit = streamHit(next.board,ray,move.shot.color);
            if (hit >= 0) move.left--;
            move.frames.push({ray,hit,left:move.left});
        }
    }
    // 全員の帰着先を出発前に確保する。足りない場合は元の状態を変更しない。
    for (const move of moves) {
        move.returnSlot = move.left ? next.waiting.indexOf(null) : -1;
        if (!move.left) continue;
        if (move.returnSlot < 0) return {blocked:true};
        next.waiting[move.returnSlot] = {...move.shot,ammo:move.left};
    }
    return {moves,next};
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

async function animateStream(context,run,runners,grid,moves,onHit,speed = 1) {
    const {width,height} = context;
    const margin = 15 * width / grid.getBoundingClientRect().width;
    const perimeter = 2*(width+height)+4;
    const msPerStep = Math.min(95,1300/perimeter)/speed;
    const impacts = [];
    const tracks = moves.map((move,i) => ({
        runner:runners[i],move,index:0,center:1,sideIndex:0,start:move.delay ?? 0,done:false,
    }));
    let time = 0, previous = context.elapsed();
    while (tracks.some(track=>!track.done) || impacts.length) {
        const now = context.elapsed();
        for (let i=impacts.length-1; i>=0; i--) {
            const {start,draw} = impacts[i];
            const progress = Math.min(1,(now-start)*speed/150);
            draw(progress);
            if (progress === 1) impacts.splice(i,1);
        }
        let nextCorner = Infinity;
        for (const track of tracks) {
            if (track.done) {
                track.runner.hidden = true;
                continue;
            }
            const {runner,move,start,sideIndex} = track;
            if (time < start) {
                nextCorner = Math.min(nextCorner,start);
                continue;
            }
            const side = ['bottom','right','top','left'][sideIndex];
            const count = sideIndex%2 ? height : width;
            const distance = time-start;
            const reverse = side === 'right' || side === 'top';
            // 両端の1歩はレーンから最初のマスの中心まで。角は必ず描画する。
            const edge = margin+.5;
            const offset = distance < 1 ? distance*edge :
                distance > count ? edge+count-1+(distance-count)*edge : edge+distance-1;
            const progress = distance === count+1 ? 1 : offset/(count+2*margin);
            runner.hidden = false;
            runner.dataset.side = side;
            runner.style.setProperty('--progress',reverse ? 1-progress : progress);
            if (!distance && !sideIndex) runner.textContent = move.shot.ammo;
            while (move.frames[track.index]?.ray.side === side && track.center <= distance) {
                const {hit,left} = move.frames[track.index++];
                track.center++;
                if (hit < 0) continue;
                const draw = onHit(hit,side,move.shot);
                draw(0);
                impacts.push({start:now,draw});
                runner.textContent = left;
                if (!left) {
                    track.done = runner.hidden = true;
                    break;
                }
            }
            if (track.done) continue;
            if (distance === count+1) {
                track.start = time;
                track.center = 1;
                if (++track.sideIndex === 4) track.done = true;
                else nextCorner = time;
            } else nextCorner = Math.min(nextCorner,start+count+1);
        }
        do {
            await new Promise(requestAnimationFrame);
            if (context.streamRun !== run) return;
        } while (!context.active);
        const current = context.elapsed();
        time = Math.min(nextCorner,time+Math.min(current-previous,32)/msPerStep);
        previous = current;
    }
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
    const viewport = document.createElement('div');
    viewport.className = 'extra-board-window stream-viewport';
    viewport.append(stage);
    body.append(viewport,streamControls(context,{viewport,stage,runner,grid,cells}));
}

function streamControls(context,view) {
    const {state,body} = context;
    const {viewport,stage,runner,grid,cells} = view;
    const showSymbols = boardSetting('showSymbols');

    const selection = document.createElement('div');
    selection.className = 'stream-selection';
    const inputs = [];
    const limit = context.streamLimit ?? 1;
    const selected = [];
    const cancel = gameButton('選択解除',() => {
        context.message('');
        selection.replaceWith(streamControls(context,view));
        body.querySelector('[aria-disabled="false"]')?.focus({preventScroll:true});
    });
    cancel.className = 'stream-cancel';
    cancel.hidden = true;
    const launch = async (area,index) => {
        if (!context.active || context.streamRun || !state.board.some(Boolean)) return;
        const repeat = selected.some(([a,i])=>a===area && i===index);
        const actions = repeat ? selected : [...selected,[area,index]];
        const batch = streamBatch(context,state,actions,limit);
        if (batch?.blocked) return context.message('待機枠が足りません。弾を使い切る駒か待機中の駒を選んでください。');
        if (!batch) return;
        context.message('');
        const feedback = selection.querySelector('.stream-feedback');
        selection.querySelectorAll('.stream-returned').forEach(button=>button.classList.remove('stream-returned'));
        if (!repeat && actions.length < limit) {
            selected.push([area,index]);
            const button = selection.querySelector('[data-focus="'+area+'-'+index+'"]');
            button.dataset.order = selected.length;
            button.setAttribute('aria-pressed','true');
            feedback.textContent = selected.length+'個・再タップで出発';
            cancel.hidden = false;
            return;
        }
        cancel.hidden = true;
        const {moves,next} = batch;
        const run = {};
        context.streamRun = run;
        feedback.textContent = limit > 1 ? moves.length+'個出発・帰着予定'+moves.filter(m=>m.returnSlot >= 0).length+'個' : '';
        context.advanceClock(false);
        inputs.forEach(button => {
            button.setAttribute('aria-disabled','true');
            delete button.dataset.order;
            button.removeAttribute('aria-pressed');
        });
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const runners = moves.map(({shot},i) => {
                const token = i ? runner.cloneNode() : runner;
                gameColor(token,context.problem,shot.color);
                if (i) stage.append(token);
                return token;
            });
            const onHit = (hit,side,shot) => streamImpact(context,grid,cells[hit],hit,side,shot);
            await animateStream(context,run,runners,grid,moves,onHit,boardSetting('streamFast') ? 2 : 1);
            if (context.streamRun !== run) return;
            runner.hidden = true;
            runners.slice(1).forEach(token=>token.remove());
        }
        // 旧セーブの形式を保ち、取り消し用の盤面は蓄積しない。
        state.history = [];
        Object.assign(state,next);
        context.streamRun = null;
        const solved = !state.board.some(Boolean);
        if (solved) context.advanceClock(true);
        if (!solved && !streamCanProgress(context,state)) {
            context.message('進める手がありません。メニューから「最初からやり直す」を選んでください。');
        }
        // 最大1万マスの再生成を避け、命中したマスと操作欄だけを更新する。
        const redraw = showSymbols !== boardSetting('showSymbols');
        context.update({render:redraw});
        if (!redraw) {
            for (const move of moves) {
                for (const {hit} of move.frames) {
                    if (hit < 0) continue;
                    const cell = cells[hit];
                    setGameCell(cell,context,hit,0);
                    cell.style.transform = '';
                    cell.classList.remove('stream-pale');
                    cell.classList.add('stream-blank');
                }
            }
            const focus = document.activeElement?.dataset.focus;
            const controls = streamControls(context,view);
            selection.replaceWith(controls);
            if (focus) controls.querySelector('[data-focus="'+focus+'"]')?.focus({preventScroll:true});
        }
        if (solved) context.complete('クリア！',[gamePicture(context)]);
        else {
            const returned = moves.filter(move=>move.returnSlot >= 0);
            body.querySelector('.stream-feedback').textContent = moves.length === 1 ? streamFeedback(moves[0]) :
                (moves.length-returned.length)+'個使い切り・'+returned.length+'個帰着';
            for (const move of returned) {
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
            if (limit > 1) {
                heading.classList.add('stream-batch-label');
                feedback.textContent = '最大'+limit+'個・再タップで出発';
            }
            heading.append(feedback,cancel);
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
        '設定で同時出発の上限を選べます。別の列や枠から上限まで選ぶか、選んだ駒をもう一度押すと出発します。選んだ順に少しずつ間を空けて進み、同時に狙うと先に出た駒が優先です。',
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
