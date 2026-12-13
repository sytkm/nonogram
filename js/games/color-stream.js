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
    if (lap.left) {
        const free = next.waiting.indexOf(null);
        if (free < 0) return {blocked:true};
        next.waiting[free] = {...shot,ammo:lap.left};
    }
    return {next,frames:lap.frames,shot};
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

function prepareStream(pixels,width,height,options) {
    const rays = streamRays(width,height);
    let queues = options?.queues;
    let walkthrough = options?.walkthrough;
    if (!options) {
        queues = Array.from({length:streamLanes},()=>[]);
        walkthrough = [];
        let board = pixels.slice();
        while (board.some(Boolean)) {
            const color = board.find(Boolean);
            const {board:next,left} = streamLap(board,rays,{color,ammo:8});
            if (left === 8) throw Error('問題を作成できませんでした。');
            const lane = walkthrough.length % streamLanes;
            queues[lane].push({color,ammo:8-left});
            walkthrough.push(['queue',lane]);
            board = next;
        }
    }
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

function renderStream(context) {
    const {state,body} = context;
    const showSymbols = boardSetting('showSymbols');
    const {grid,cells} = gameBoard(context,'色ブロックの盤面');
    grid.classList.add('stream-grid');
    if (Math.max(context.width,context.height) > 32) grid.classList.add('stream-many-cells');
    cells.forEach((cell,i) => {
        cell.tabIndex = -1;
        setGameCell(cell,context,i,state.board[i]);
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
    stage.append(grid);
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
        context.advanceClock(false);
        inputs.forEach(button => { button.setAttribute('aria-disabled','true'); });
        context.message('');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        gameColor(runner,context.problem,move.shot.color);
        runner.hidden = reduced;
        for (const {ray,hit,left} of move.frames) {
            runner.textContent = left;
            runner.style.left = (ray.side==='left' ? '0%' : ray.side==='right' ? '100%' : (ray.x+.5)/context.width*100+'%');
            runner.style.top = (ray.side==='top' ? '0%' : ray.side==='bottom' ? '100%' : (ray.y+.5)/context.height*100+'%');
            if (!reduced) {
                const deadline = context.elapsed() + Math.min(95,1200/move.frames.length);
                do {
                    await new Promise(requestAnimationFrame);
                    if (context.streamRun !== run) return;
                } while (!context.active || context.elapsed() < deadline);
            }
            if (hit >= 0) {
                setGameCell(cells[hit],context,hit,0);
            }
        }
        const {board,head,waiting,history} = state;
        state.history = [...history,{board,head,waiting}].slice(-30);
        Object.assign(state,move.next);
        context.streamRun = null;
        const solved = !state.board.some(Boolean);
        if (solved) context.advanceClock(true);
        if (!solved && !streamCanProgress(context,state)) {
            context.message('進める手がありません。「元に戻す」か「最初からやり直す」を選んでください。');
        }
        context.update();
        if (solved) context.complete('クリア！',[gamePicture(context)]);
    };
    function row(label,area,shots) {
        const heading = document.createElement('p');
        heading.textContent = label;
        const group = document.createElement('div');
        group.className = 'extra-tray stream-controls stream-controls-' + area;
        group.setAttribute('role','group');
        group.setAttribute('aria-label',label);
        const buttons = shots.map((shot,i) => {
            const label = shot ? '色 ' + shot.color + ' · ' + shot.ammo + '発' : '空';
            const visible = !shot ? '' : showSymbols ? label : shot.ammo + '発';
            const button = gameButton(visible, () => launch(area,i));
            button.dataset.focus = area+'-'+i;
            button.setAttribute('aria-disabled', String(!shot || !state.board.some(Boolean)));
            button.setAttribute('aria-label',(i+1)+'番 '+label);
            if (shot) gameColor(button,context.problem,shot.color);
            if (area === 'queue' && shot) {
                const preview = context.queues[i][state.head[i]+1];
                const next = document.createElement('small');
                next.className = 'stream-next';
                if (preview) {
                    const nextLabel = '次 色 ' + preview.color + ' · ' + preview.ammo + '発';
                    next.textContent = showSymbols ? nextLabel : '次 ' + preview.ammo + '発';
                    button.setAttribute('aria-label', (i+1) + '番 ' + label + '、' + nextLabel);
                    gameColor(next, context.problem, preview.color);
                } else next.textContent = '次 なし';
                button.append(next);
            }
            group.append(button);
            inputs.push(button);
            return button;
        });
        setupGameArrows(group,buttons,shots.length);
        selection.append(heading,group);
    }
    row('待機枠','waiting',state.waiting);
    row('出発待ち','queue',context.queues.map((queue,i) => queue[state.head[i]]));
    const undo = gameButton('元に戻す',() => {
        if (context.streamRun || !state.history.length) return;
        Object.assign(state,state.history.pop());
        context.message('');
        context.clearResult();
        context.update();
    });
    undo.disabled = !state.history.length;
    undo.dataset.focus = 'undo-stream';
    const viewport = document.createElement('div');
    viewport.className = 'extra-board-window stream-viewport';
    viewport.append(stage);
    const actions = document.createElement('div');
    actions.className = 'toolbar-group stream-actions';
    actions.append(undo);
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
        actions.append(zoom);
    }
    selection.append(actions);
    body.append(viewport,selection);
}

imageGames.set('color-stream',{
    name:'流れる色のパズル',
    colors:10,
    howTo:[
        '列の先頭か待機枠にある発射体を押して送り出します。',
        '発射体は盤面の周りを進み、正面の一番手前にあるブロックが同じ色なら、弾を1つ使って消します。',
        '弾が残ると待機枠に戻ります。そこからもう一度送り出せます。',
        'すべてのブロックを消すとクリアです。手詰まりになったら「元に戻す」を押します。',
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
        // 最初の赤は青に遮られる。外側を開けてから待機中の赤を再投入する。
        return {
            queues:[
                [{color:1,ammo:1},{color:2,ammo:8},{color:2,ammo:8},{color:2,ammo:7},{color:3,ammo:4}],
                [{color:2,ammo:8},{color:2,ammo:8},{color:2,ammo:1}],
                [{color:2,ammo:8},{color:2,ammo:8},{color:1,ammo:7}],
                [{color:2,ammo:8},{color:2,ammo:8},{color:1,ammo:4}],
            ],
            walkthrough:[
                ['queue',0],['queue',0],['queue',1],['queue',2],['queue',3],['queue',0],['queue',1],['queue',2],
                ['queue',3],['queue',0],['queue',1],['waiting',0],['queue',2],['queue',3],['queue',0],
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
