const jewelSlots = 10;

function jewelTarget(data) {
    return data.target ?? data.pixels;
}

function groupJewelTray(tray) {
    const groups = new Map();
    for (const color of tray) {
        if (!color) continue;
        groups.set(color,(groups.get(color) ?? 0)+1);
    }
    const packed = [];
    for (const [color,count] of groups) for (let i=0; i<count; i++) packed.push(color);
    tray.splice(0,tray.length,...packed,...Array(tray.length-packed.length).fill(0));
}

function jewelSource(data,state,area,index) {
    const source = area === 'board' ? state.board : state.tray;
    const color = source[index];
    if (!color || area === 'board' && color === jewelTarget(data)[index]) return null;
    const indices = area === 'board'
        ? connectedCells(index,data.width,data.height,i => source[i] === color && jewelTarget(data)[i] !== color,true)
        : source.flatMap((item,i) => item === color ? [i] : [])
            .sort((a,b) => Math.abs(a-index)-Math.abs(b-index) || a-b);
    return {area,index,color,indices};
}

function moveJewels(data,state,selection,area,index,onMove) {
    if (!selection?.indices.length || selection.area === area && area === 'tray') return 0;
    const destination = area === 'board' ? state.board : state.tray;
    if (destination[index] !== 0) return 0;
    const targets = area === 'board'
        ? connectedCells(index,data.width,data.height,i => destination[i] === 0 && jewelTarget(data)[i] === selection.color,true)
        : Array.from({length:destination.length},(_,step) => (index+step)%destination.length).filter(i => destination[i] === 0);
    const source = selection.area === 'board' ? state.board : state.tray;
    const moved = Math.min(selection.indices.length,targets.length);
    const held = selection.area === 'tray' ? selection.indices.length - moved : 0;
    selection.indices.splice(0,moved).forEach((from,i) => {
        source[from] = 0;
        destination[targets[i]] = selection.color;
        onMove?.(selection.area,from,area,targets[i],selection.color);
    });
    if (moved && (area === 'tray' || selection.area === 'tray')) groupJewelTray(state.tray);
    if (moved && held) {
        selection.indices = state.tray.flatMap((color,i) => color === selection.color ? [i] : []);
        selection.index = selection.indices[0];
    }
    return moved;
}

function jewelSolved(data,state) {
    return state.board.every((color,i) => color === jewelTarget(data)[i]) && state.tray.every(color => !color);
}

function jewelCanContinue(data,state) {
    const openColors = new Set(jewelTarget(data).filter((color,i) => color && !state.board[i]));
    return state.tray.some(color => openColors.has(color)) || state.board.some((color,i) =>
        color && color !== jewelTarget(data)[i] && (state.tray.includes(0) || openColors.has(color)));
}

function jewelGreedySolves(data, board) {
    const state = {board:board.slice(),tray:Array(jewelSlots).fill(0)};
    const pixels = jewelTarget(data);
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
    const background = Math.max(...pixels)+1;
    const target = pixels.map(color => color || background);
    const counts = new Map();
    target.forEach((color,i) => {
        if (!color) return;
        if (!counts.has(color)) counts.set(color,[]);
        counts.get(color).push(i);
    });
    if (counts.size < 2) throw Error('色が2色以上ある画像を選んでください。');
    const board = target.slice();
    let first;
    while (true) {
        const [a,b] = [...counts.values()].sort((a,b) => b.length-a.length);
        if (!b?.length) break;
        const x = a.pop(), y = b.pop();
        first ??= [x,y];
        [board[x],board[y]] = [board[y],board[x]];
    }
    const initial = Array.isArray(options?.board) && options.background !== true
        ? options.board.map((color,i) => pixels[i] === 0 && color === 0 ? background : color)
        : options?.board ?? board;
    const data = {pixels,target,background,width,height};
    const valid = validJewels(data,{board:initial,tray:Array(jewelSlots).fill(0)});
    if (!valid || initial.every((color,i) => color === target[i])) throw Error('ジュエルの初期配置が不正です。');
    if (jewelGreedySolves(data,initial)) return {initialBoard:initial,target,background};
    if (options) throw Error('この配置では解ける手順を確認できませんでした。');
    const [a,b] = first;
    const fallback = target.slice();
    [fallback[a],fallback[b]] = [fallback[b],fallback[a]];
    return {initialBoard:fallback,target,background};
}

function validJewels(data,state) {
    if (!Array.isArray(state?.board) || !Array.isArray(state.tray) ||
        state.board.length !== data.pixels.length || state.tray.length !== jewelSlots) return false;
    if (state.board.some((color,i) => color && !jewelTarget(data)[i])) return false;
    const original = jewelTarget(data).filter(Boolean).sort((a,b) => a-b);
    const stored = [...state.board,...state.tray];
    if (stored.some(color => !Number.isInteger(color) || color < 0)) return false;
    const live = stored.filter(Boolean).sort((a,b) => a-b);
    return original.length === live.length && original.every((color,i) => color === live[i]);
}

function renderJewels(context) {
    const {state,body} = context;
    const target = jewelTarget(context);
    const showSymbols = boardSetting('showSymbols');
    const focus = document.activeElement?.dataset.focus;
    const view = context.jewelView ?? makeView();
    function makeView() {
        const {grid,cells} = gameBoard(context,'ジュエルの盤面');
        grid.classList.add('jewel-grid');
        const viewport = document.createElement('div');
        viewport.className = 'extra-board-window jewel-board-window';
        viewport.append(grid);
        const tray = document.createElement('div');
        tray.className = 'extra-tray jewel-tray';
        tray.setAttribute('role','group');
        tray.setAttribute('aria-label','一時置き場');
        const buttons = Array.from({length:jewelSlots},(_,i) => {
            const button = gameButton('',null);
            button.className = 'extra-cell';
            button.dataset.focus = 'tray-'+i;
            tray.append(button);
            return button;
        });
        setupGameArrows(tray,buttons,jewelSlots);
        body.append(viewport,tray);
        return context.jewelView = {cells,buttons,values:new Map()};
    }
    function act(area,index) {
        const state = context.state;
        const current = state.selection;
        if (moveJewels(context,state,current,area,index)) {
            const solved = jewelSolved(context,state);
            context.message(jewelCanContinue(context,state) || solved ? '' :
                '移せるジュエルがありません。「最初からやり直す」で戻れます。');
            context.advanceClock(solved);
            context.update();
            if (solved) context.complete('クリア！',[gamePicture(context)]);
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
    function colorLabel(color) {
        return color === context.background ? '背景色' : '色 ' + paletteSymbol(color,0);
    }
    function paint(element,color,base) {
        const display = value => value === context.background ? 0 : value;
        gameColor(element,context.problem,display(base));
        element.classList.toggle('jewel-empty',!color);
        if (!color) {
            element.textContent = showSymbols && base ? paletteSymbol(base,0) : '';
            return;
        }
        const chip = document.createElement('span');
        chip.className = 'jewel-chip';
        gameColor(chip,context.problem,display(color));
        if (showSymbols) chip.textContent = paletteSymbol(color,0);
        chip.setAttribute('aria-hidden','true');
        element.replaceChildren(chip);
    }
    const selected = new Set(state.selection?.indices);
    const marked = [];
    function draw(element,area,i,color,base) {
        const playing = state.selection?.area === area && selected.has(i);
        const fixed = area === 'board' && color === base;
        const name = element.dataset.focus;
        const old = view.values.get(name);
        if (!old || old.color !== color || old.symbols !== showSymbols) {
            paint(element,color,base);
            const position = area === 'board'
                ? (Math.floor(i/context.width)+1)+'行'+(i%context.width+1)+'列、土台 '+colorLabel(base)
                : (i+1)+'枠目';
            element.setAttribute('aria-label',position+'、'+(color ? colorLabel(color) : '空き')+(fixed ? '、固定済み' : ''));
            element.setAttribute('aria-disabled',String(fixed));
        }
        if (!old || old.playing !== playing) element.setAttribute('aria-pressed',String(playing));
        if (!old || old.color !== color || old.symbols !== showSymbols || old.playing !== playing) {
            view.values.set(name,{color,symbols:showSymbols,playing});
        }
        if (!old) element.onclick = () => act(area,i);
        if (playing) marked.push(element);
    }
    view.cells.forEach((cell,i) => draw(cell,'board',i,state.board[i],target[i]));
    view.buttons.forEach((cell,i) => draw(cell,'tray',i,state.tray[i],0));
    body.onkeydown = event => {
        if (event.key === 'Escape' && state.selection) {
            state.selection = null;
            context.update({persist:false});
        }
    };
    if (focus?.startsWith('tray-') && !state.tray[Number(focus.slice(5))] && marked.length) {
        marked[0].focus({preventScroll:true});
        return false;
    }
    return true;
}

imageGames.set('jewel-coloring',{
    name:'Pixel Jewel', persistentBoard:true, playHeader:true,
    colors:15,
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
    options:context => ({board:context.initialBoard,slots:jewelSlots,background:true}),
    migrateState(context,state,options) {
        if (options?.background === true || !Array.isArray(state?.board)) return state;
        return {...state,board:state.board.map((color,i) => !color && !context.pixels[i] ? context.background : color)};
    },
    restore:context => { context.state.selection = null; groupJewelTray(context.state.tray); },
    valid:validJewels,
    render:renderJewels,
    result:context => jewelSolved(context,context.state) ? ['クリア！',[gamePicture(context)]] : null,
});
