const jewelSlots = 10;

function jewelSource(data,state,area,index) {
    const source = area === 'board' ? state.board : state.tray;
    const color = source[index];
    if (!color || area === 'board' && color === data.pixels[index]) return null;
    const indices = area === 'board'
        ? connectedCells(index,data.width,data.height,i => source[i] === color && data.pixels[i] !== color,true)
        : source.flatMap((item,i) => item === color ? [i] : [])
            .sort((a,b) => Math.abs(a-index)-Math.abs(b-index) || a-b);
    return {area,index,color,indices};
}

function moveJewels(data,state,selection,area,index,onMove) {
    if (!selection?.indices.length || selection.area === area && area === 'tray') return 0;
    const destination = area === 'board' ? state.board : state.tray;
    if (destination[index] !== 0) return 0;
    const targets = area === 'board'
        ? connectedCells(index,data.width,data.height,i => destination[i] === 0 && data.pixels[i] === selection.color,true)
        : Array.from({length:destination.length},(_,step) => (index+step)%destination.length).filter(i => destination[i] === 0);
    const source = selection.area === 'board' ? state.board : state.tray;
    const moved = Math.min(selection.indices.length,targets.length);
    selection.indices.splice(0,moved).forEach((from,i) => {
        source[from] = 0;
        destination[targets[i]] = selection.color;
        onMove?.(selection.area,from,area,targets[i],selection.color);
    });
    return moved;
}

function jewelSolved(data,state) {
    return state.board.every((color,i) => color === data.pixels[i]) && state.tray.every(color => !color);
}

function jewelCanContinue(data,state) {
    const openColors = new Set(data.pixels.filter((color,i) => color && !state.board[i]));
    return state.tray.some(color => openColors.has(color)) || state.board.some((color,i) =>
        color && color !== data.pixels[i] && (state.tray.includes(0) || openColors.has(color)));
}

function jewelGreedySolves(data, board) {
    const state = {board:board.slice(),tray:Array(jewelSlots).fill(0)};
    const {pixels} = data;
    const holes = new Map(), wrong = new Map();
    let remaining = 0;
    for (let i=0; i<pixels.length; i++) {
        if (state.board[i] === pixels[i]) continue;
        remaining++;
        if (!wrong.has(state.board[i])) wrong.set(state.board[i],new Set());
        wrong.get(state.board[i]).add(i);
    }
    function changed(source,from,destination,to,color) {
        if (source === 'board') {
            wrong.get(color).delete(from);
            const base = pixels[from];
            if (!holes.has(base)) holes.set(base,new Set());
            holes.get(base).add(from);
        }
        if (destination === 'board') {
            const open = holes.get(pixels[to]);
            open.delete(to);
            if (!open.size) holes.delete(pixels[to]);
            remaining--;
        }
    }
    function firstWrong(requireDestination) {
        let first = Infinity;
        for (const [color,indices] of wrong) {
            if (!requireDestination || holes.has(color)) first = Math.min(first,indices.values().next().value ?? Infinity);
        }
        return first;
    }
    for (let step=0; step<pixels.length*3 && remaining; step++) {
        const traySource = state.tray.findIndex(color => holes.has(color));
        const boardSource = firstWrong(true);
        if (traySource >= 0 || Number.isFinite(boardSource)) {
            const area = traySource >= 0 ? 'tray' : 'board';
            const selection = jewelSource(data,state,area,traySource >= 0 ? traySource : boardSource);
            moveJewels(data,state,selection,'board',Math.min(...holes.get(selection.color)),changed);
            continue;
        }
        const empty = state.tray.indexOf(0), from = firstWrong(false);
        if (empty < 0 || !Number.isFinite(from)) return false;
        moveJewels(data,state,jewelSource(data,state,'board',from),'tray',empty,changed);
    }
    return remaining === 0;
}

function prepareJewels(pixels,width,height,options) {
    const counts = new Map();
    pixels.forEach((color,i) => {
        if (!color) return;
        if (!counts.has(color)) counts.set(color,[]);
        counts.get(color).push(i);
    });
    if (counts.size < 2) throw Error('色が2色以上ある画像を選んでください。');
    const board = pixels.slice();
    let first;
    while (true) {
        const [a,b] = [...counts.values()].sort((a,b) => b.length-a.length);
        if (!b?.length) break;
        const x = a.pop(), y = b.pop();
        first ??= [x,y];
        [board[x],board[y]] = [board[y],board[x]];
    }
    const initial = options?.board ?? board;
    const data = {pixels,width,height};
    const valid = validJewels(data,{board:initial,tray:Array(jewelSlots).fill(0)});
    if (!valid || initial.every((color,i) => color === pixels[i])) throw Error('ジュエルの初期配置が不正です。');
    if (jewelGreedySolves(data,initial)) return {initialBoard:initial};
    if (options) throw Error('この配置では解ける手順を確認できませんでした。');
    const [a,b] = first;
    const fallback = pixels.slice();
    [fallback[a],fallback[b]] = [fallback[b],fallback[a]];
    return {initialBoard:fallback};
}

function validJewels(data,state) {
    if (!Array.isArray(state?.board) || !Array.isArray(state.tray) ||
        state.board.length !== data.pixels.length || state.tray.length !== jewelSlots) return false;
    if (state.board.some((color,i) => color && !data.pixels[i])) return false;
    const original = data.pixels.filter(Boolean).sort((a,b) => a-b);
    const stored = [...state.board,...state.tray];
    if (stored.some(color => !Number.isInteger(color) || color < 0)) return false;
    const live = stored.filter(Boolean).sort((a,b) => a-b);
    return original.length === live.length && original.every((color,i) => color === live[i]);
}

function renderJewels(context) {
    const {state,body} = context;
    const {grid,cells} = gameBoard(context,'ジュエルの盤面');
    const viewport = document.createElement('div');
    viewport.className = 'extra-board-window';
    viewport.append(grid);
    const selection = document.createElement('p');
    selection.setAttribute('role','status');
    const tray = document.createElement('div');
    tray.className = 'extra-tray jewel-tray';
    tray.setAttribute('role','group');
    tray.setAttribute('aria-label','一時置き場');
    function act(area,index) {
        const current = state.selection;
        if (moveJewels(context,state,current,area,index)) {
            context.message(jewelCanContinue(context,state) || jewelSolved(context,state) ? '' :
                '移せるジュエルがありません。「最初からやり直す」で戻れます。');
            context.update();
            if (jewelSolved(context,state)) context.complete('クリア！',[gamePicture(context)]);
            return;
        }
        const next = jewelSource(context,state,area,index);
        if (next) {
            state.selection = current?.area === area && current.index === index && current.indices.length ? null : next;
            context.message('');
            context.update({persist:false});
        } else if (current?.indices.length) {
            context.message('空いている置き場か、同じ色の空いた土台を選んでください。');
        }
    }
    function mark(element,area,index) {
        element.setAttribute('aria-pressed',String(state.selection?.area === area && state.selection.indices.includes(index)));
    }
    cells.forEach((cell,i) => {
        const base = context.pixels[i], jewel = state.board[i];
        const fixed = Boolean(jewel && jewel === base);
        setGameCell(cell,context,i,base,jewel ? 'ジュエル 色'+jewel+(fixed ? '、固定済み' : '') : base ? '置けるマス' : '背景');
        if (base) cell.textContent = base;
        if (jewel) {
            const chip = document.createElement('span');
            chip.className = 'jewel-chip';
            gameColor(chip,context.problem,jewel);
            chip.textContent = jewel;
            cell.append(chip);
        }
        mark(cell,'board',i);
        cell.onclick = () => act('board',i);
        if (!base || fixed) cell.setAttribute('aria-disabled','true');
    });
    const buttons = state.tray.map((color,i) => {
        const button = gameButton(color ? String(color) : '空',() => act('tray',i));
        button.dataset.focus = 'tray-'+i;
        button.setAttribute('aria-label',(i+1)+'枠目、'+(color ? '色'+color : '空き'));
        gameColor(button,context.problem,color);
        mark(button,'tray',i);
        tray.append(button);
        return button;
    });
    setupGameArrows(tray,buttons,5);
    selection.textContent = state.selection ? '色 '+state.selection.color+' を選択中 · 残り '+state.selection.indices.length+' 個' : '置き場 '+state.tray.filter(Boolean).length+' / '+jewelSlots;
    const clear = () => { state.selection = null; context.update({persist:false}); };
    body.onkeydown = event => { if (event.key === 'Escape' && state.selection) clear(); };
    body.append(viewport,selection,tray);
    if (state.selection) {
        const action = gameButton('選択を解除',clear);
        action.dataset.focus = 'jewel-deselect';
        body.append(action);
    }
}

imageGames.set('jewel-coloring',{
    name:'ジュエルカラーリング',guide:'同色のかたまりを選び、置き場か同じ色の空いた土台に移します。',
    limit:30,colors:15,
    // チューリップの自作サンプル。
    sample:() => sampleImage([
        '0000000000',
        '0010000100',
        '0011001100',
        '0011111100',
        '0011111100',
        '0001111000',
        '0000330000',
        '0033333300',
        '0000330000',
        '0000330000',
    ]),
    prepare:prepareJewels,
    initial:context => ({board:context.initialBoard.slice(),tray:Array(jewelSlots).fill(0),selection:null}),
    options:context => ({board:context.initialBoard, slots:jewelSlots}),
    restore:context => { context.state.selection = null; },
    valid:validJewels,
    render:renderJewels,
    result:context => jewelSolved(context,context.state) ? ['クリア！',[gamePicture(context)]] : null,
});
