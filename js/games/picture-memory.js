const memoryDurations = [10,20,30];

function memoryDifference(expected,painted) {
    return expected.reduce((count,color,i) => count + Number(color !== painted[i]),0);
}

function memoryResult(context) {
    const {state} = context;
    const compare = document.createElement('div');
    compare.className = 'memory-compare';
    for (const [label,pixels] of [['見本',context.pixels],['入力した絵',state.painted]]) {
        const figure = document.createElement('figure');
        const caption = document.createElement('figcaption');
        caption.textContent = label;
        const image = gamePicture(context,pixels);
        image.setAttribute('aria-label',label);
        image.setAttribute('role','img');
        figure.append(caption,image);
        compare.append(figure);
    }
    const seen = document.createElement('p');
    seen.textContent = '見本を見た回数 '+state.views+'回';
    return [seen,compare];
}

function clearMemoryTimer(context) {
    if (!context.memory) return;
    clearInterval(context.memory.timer);
    document.removeEventListener('visibilitychange',context.memory.visibility);
    context.memory = null;
}

function showMemory(context) {
    const {state} = context;
    if (context.memory || state.views >= 2 || state.ended) return;
    state.views++;
    let remaining = state.seconds*1000;
    let started = document.hidden ? null : performance.now();
    const hide = () => {
        clearMemoryTimer(context);
        context.update({persist:false});
        context.body.querySelector('.extra-cell')?.focus({preventScroll:true});
    };
    const countdown = () => Math.max(0,remaining-(started === null ? 0 : performance.now()-started));
    const tick = () => {
        const left = countdown();
        const timer = context.body.querySelector('[data-memory-timer]');
        if (timer) timer.textContent = '残り '+Math.ceil(left/1000)+'秒';
        if (left === 0) hide();
    };
    const visibility = () => {
        if (document.hidden) {
            remaining = countdown();
            started = null;
        } else if (started === null) started = performance.now();
        tick();
    };
    document.addEventListener('visibilitychange',visibility);
    context.memory = {hide, visibility, timer:setInterval(tick,100)};
    context.message('');
    context.update();
    tick();
    context.body.querySelector('.extra-cell')?.focus({preventScroll:true});
}

function renderMemory(context) {
    const {state,body} = context;
    const viewing = Boolean(context.memory);
    if (!state.views && !state.ended) {
        const choices = document.createElement('label');
        choices.append('見本を表示する時間 ');
        const select = document.createElement('select');
        for (const seconds of memoryDurations) {
            const option = document.createElement('option');
            option.value = seconds;
            option.textContent = seconds+'秒';
            select.append(option);
        }
        select.value = state.seconds;
        select.disabled = context.shareDuration !== undefined;
        select.onchange = () => { state.seconds = Number(select.value); };
        choices.append(select);
        body.append(choices,gameButton('見本を見る',() => showMemory(context)));
    }
    if (viewing) {
        const timer = document.createElement('p');
        timer.dataset.memoryTimer = '';
        timer.setAttribute('role','timer');
        body.append(timer,gameButton('見本を隠す',context.memory.hide));
    }
    const {grid,cells} = gameBoard(context,viewing ? '覚える見本' : '入力した絵');
    const choose = color => {
        state.selected = color;
        for (const item of palette.children) item.setAttribute('aria-pressed',String(Number(item.dataset.color) === color));
    };
    const paint = (cell,i) => {
        if (viewing || !state.views || state.ended) return;
        state.painted[i] = state.selected;
        setGameCell(cell,context,i,state.selected);
        cell.textContent = state.selected || '';
        context.update({render:false});
    };
    const visible = viewing ? context.pixels : state.painted;
    cells.forEach((cell,i) => {
        setGameCell(cell,context,i,visible[i]);
        cell.textContent = visible[i] || '';
        cell.onclick = () => paint(cell,i);
        if (viewing || !state.views || state.ended) cell.setAttribute('aria-disabled','true');
    });
    const win = document.createElement('div');
    win.className = 'extra-board-window';
    win.append(grid);
    body.append(win);
    if (viewing || !state.views || state.ended) return;

    const palette = document.createElement('div');
    palette.className = 'extra-tray memory-palette';
    palette.setAttribute('role','group');
    palette.setAttribute('aria-label','パレット');
    const colors = context.problem.palette.map((_,color) => {
        const button = gameButton(color ? '色 '+color : '消しゴム',() => choose(color));
        button.dataset.color = color;
        button.dataset.focus = 'memory-color-'+color;
        gameColor(button,context.problem,color);
        palette.append(button);
        return button;
    });
    setupGameArrows(palette,colors);
    choose(state.selected);
    const actions = document.createElement('div');
    actions.className = 'toolbar-group';
    const finish = cleared => {
        state.ended = cleared ? 'clear' : 'answer';
        context.message('');
        context.update();
        context.complete(cleared ? 'クリア！' : '答えと入力した絵',memoryResult(context));
    };
    actions.append(gameButton('答え合わせ',() => {
        const differences = memoryDifference(context.pixels,state.painted);
        if (differences) context.message('異なるマスが '+differences+' 個あります。直してもう一度試せます。');
        else finish(true);
    }));
    if (state.views < 2) actions.append(gameButton('見本をもう一度',() => showMemory(context)));
    actions.append(gameButton('答えを見て終了',() => {
        if (confirm('答えを表示して、この回を終了しますか？')) finish(false);
    }));
    body.append(palette,actions);
}

imageGames.set('picture-memory',{
    name:'ドット絵の記憶パズル',guide:'見本を覚えて、隠れたあとに色と位置を再現します。',
    limit:10,colors:4,
    // 傘の自作サンプル。
    sample:() => sampleImage([
        '0000000000',
        '0001111000',
        '0011111100',
        '0111111110',
        '1111111111',
        '0000200000',
        '0000200000',
        '0000200000',
        '0022200000',
        '0000000000',
    ]),
    prepare(pixels,width,height,options) {
        if (options && !memoryDurations.includes(options.seconds)) throw Error('見本を表示する時間が不正です。');
        return {shareDuration:options?.seconds, colorCount:new Set(pixels.filter(Boolean)).size};
    },
    initial:context => ({painted:context.pixels.map(()=>0),selected:1,views:0,seconds:context.shareDuration ?? 10,ended:null}),
    options:(context,state) => ({seconds:state.seconds}),
    valid(context,state) {
        return Array.isArray(state?.painted) && state.painted.length === context.pixels.length &&
            state.painted.every(color => Number.isInteger(color) && color >= 0 && color <= context.colorCount) &&
            Number.isInteger(state.selected) && state.selected >= 0 && state.selected <= context.colorCount &&
            [0,1,2].includes(state.views) && memoryDurations.includes(state.seconds) &&
            [null,'clear','answer'].includes(state.ended) &&
            (state.ended !== 'clear' || !memoryDifference(context.pixels,state.painted));
    },
    cleanup:clearMemoryTimer,
    render:renderMemory,
    result:context => context.state.ended ? [context.state.ended === 'clear' ? 'クリア！' : '答えと入力した絵',memoryResult(context)] : null,
});
