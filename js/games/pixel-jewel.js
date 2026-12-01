const jewelSlots = 30;
const jewelUnlockSteps = 5;
const jewelSlotsPerColor = 4;
const jewelTrayColumns = 10;

function jewelTarget(data) {
    return data.target ?? data.pixels;
}

function jewelUnfinishedColors(target,board) {
    const colors = new Set();
    for (let i=0; i<target.length; i++) if (target[i] !== board[i]) colors.add(target[i]);
    return colors;
}

function jewelTrayCapacity(data,state) {
    const initial = data.initialUnfinishedColors;
    if (!initial) return state.tray.length;
    const unfinished = jewelUnfinishedColors(jewelTarget(data),state.board);
    const completed = initial.size - unfinished.size;
    const stepsLeft = Math.max(0,Math.min(jewelUnlockSteps,initial.size)-completed);
    return jewelSlots - stepsLeft*jewelSlotsPerColor;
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
    const limit = area === 'tray' ? jewelTrayCapacity(data,state) : destination.length;
    if (index >= limit || destination[index] !== 0) return 0;
    const targets = area === 'board'
        ? connectedCells(index,data.width,data.height,i => destination[i] === 0 && jewelTarget(data)[i] === selection.color,true)
        : Array.from({length:limit},(_,step) => (index+step)%limit).filter(i => destination[i] === 0);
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
    const firstEmpty = state.tray.indexOf(0);
    const hasTraySpace = firstEmpty >= 0 && firstEmpty < jewelTrayCapacity(data,state);
    return state.tray.some(color => openColors.has(color)) || state.board.some((color,i) =>
        color && color !== jewelTarget(data)[i] && (hasTraySpace || openColors.has(color)));
}

function jewelGreedySolves(data, board) {
    const state = {board:board.slice(),tray:Array(jewelSlots).fill(0)};
    const pixels = jewelTarget(data);
    const rules = {...data,initialUnfinishedColors:jewelUnfinishedColors(pixels,board)};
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
            moveJewels(rules,state,selection,'board',Math.min(...holes.get(selection.color)),changed);
            continue;
        }
        const empty = state.tray.indexOf(0), from = firstWrong(false);
        if (empty < 0 || !Number.isFinite(from) ||
            !moveJewels(rules,state,jewelSource(data,state,'board',from),'tray',empty,changed)) return false;
    }
    return remaining === 0;
}

function jewelColorRegions(target,width,height) {
    const remaining = new Set(target.keys());
    const colors = new Map();
    while (remaining.size) {
        const start = remaining.values().next().value;
        const color = target[start];
        const cells = connectedCells(start,width,height,i => remaining.has(i) && target[i] === color,true);
        cells.forEach(i => remaining.delete(i));
        if (!colors.has(color)) colors.set(color,{count:0,regions:[]});
        const group = colors.get(color);
        group.count += cells.length;
        group.regions.push({cells, next:0});
    }
    for (const group of colors.values()) {
        group.regions.sort((a,b) => b.cells.length-a.cells.length);
    }
    return [...colors.values()];
}

function groupedJewelRotations(target,colors) {
    const ordered = colors.flatMap(group => group.regions.flatMap(region => region.cells));
    const largest = Math.max(...colors.map(group => group.count));
    const other = ordered.length-largest;
    // 同色を一続きに並べてずらすと、多数色が半分を超えた分だけが元の色に重なる。
    const offsets = new Set([largest,other,Math.floor((largest+other)/2)]);
    return [...offsets].map(offset => {
        const board = Array(ordered.length);
        ordered.forEach((index,i) => { board[index] = target[ordered[(i+offset)%ordered.length]]; });
        return board;
    });
}

function groupedJewelSwaps(colors) {
    const swaps = [];
    while (true) {
        colors.sort((a,b) => b.count-a.count);
        const [a,b] = colors;
        if (!b.count) return swaps;
        const x = a.regions[0], y = b.regions[0];
        const size = Math.min(x.cells.length-x.next,y.cells.length-y.next,jewelSlots);
        const pairs = [];
        for (let n=0; n<size; n++) pairs.push([x.cells[x.next++],y.cells[y.next++]]);
        swaps.push(pairs);
        a.count -= size;
        b.count -= size;
        if (x.next === x.cells.length) a.regions.shift();
        if (y.next === y.cells.length) b.regions.shift();
    }
}

function prepareJewels(pixels,width,height,options) {
    const background = Math.max(...pixels)+1;
    const target = pixels.map(color => color || background);
    const data = {pixels,target,background,width,height};
    const prepared = initialBoard => ({
        initialBoard,target,background,initialUnfinishedColors:jewelUnfinishedColors(target,initialBoard),
    });
    if (options) {
        const {board,slots} = options;
        if (slots !== jewelSlots) throw Error('置き場の枠数が不正です。');
        if (!validJewels(data,{board,tray:Array(jewelSlots).fill(0)}) ||
            board.every((color,i) => color === target[i])) throw Error('ジュエルの初期配置が不正です。');
        if (!jewelGreedySolves(data,board)) throw Error('この配置では解ける手順を確認できませんでした。');
        return prepared(board);
    }

    const colors = jewelColorRegions(target,width,height);
    if (colors.length < 2) throw Error('色が2色以上ある画像を選んでください。');
    for (const board of groupedJewelRotations(target,colors)) {
        if (jewelGreedySolves(data,board)) return prepared(board);
    }

    // 置き場の段階解放を含めて解ける配置を選ぶ。次にまとまり同士の交換、最後に一組の交換を試す。
    const swaps = groupedJewelSwaps(colors);
    function applySwaps(pairs) {
        const board = target.slice();
        for (const [x,y] of pairs) [board[x],board[y]] = [board[y],board[x]];
        return board;
    }
    for (const pairs of [swaps.flat(),swaps[0]]) {
        const board = applySwaps(pairs);
        if (jewelGreedySolves(data,board)) return prepared(board);
    }
    return prepared(applySwaps([swaps[0][0]]));
}

function validJewels(data,state) {
    if (!Array.isArray(state?.board) || !Array.isArray(state.tray) ||
        state.board.length !== data.pixels.length || state.tray.length !== jewelSlots) return false;
    if (state.board.some((color,i) => color && !jewelTarget(data)[i])) return false;
    const original = jewelTarget(data).filter(Boolean).sort((a,b) => a-b);
    const stored = [...state.board,...state.tray];
    if (stored.some(color => !Number.isInteger(color) || color < 0)) return false;
    const live = stored.filter(Boolean).sort((a,b) => a-b);
    return state.tray.slice(jewelTrayCapacity(data,state)).every(color => !color) &&
        original.length === live.length && original.every((color,i) => color === live[i]);
}

function setupJewelViewport(context,{grid,cells,viewport,tray,buttons}) {
    const stage = document.createElement('div');
    stage.className = 'jewel-stage';
    viewport.style.setProperty('--jewel-rows',context.height);
    const controls = byId('pixel-jewel-zoom').content.cloneNode(true);
    const panel = controls.querySelector('#board-minimap');
    stage.append(viewport,panel);
    context.body.append(stage,controls,tray);
    const minimapCells = Array.from({length:context.height},(_,y) =>
        context.state.board.slice(y*context.width,(y+1)*context.width).map(color => color || -1));
    const palette = [...context.problem.palette,[255,255,255]];
    let minimap;
    const boardView = createBoardViewport({
        viewport,canvas:grid,columns:context.width,rows:context.height,leftClueCount:0,topClueCount:0,
        shouldStickClues:() => false,beforeResize:() => {},
        redraw:() => grid.classList.toggle('jewel-overview',boardView.cellSize < 10),
        afterResize:() => minimap?.updateViewport(),
    });
    minimap = createBoardMinimap({cells:minimapCells,palette,blank:0,viewport,leftClueCount:0,topClueCount:0,boardView});
    viewport.addEventListener('scroll',minimap.updateViewport);
    function refreshViewport() {
        boardView.updateZoomButtons();
        minimap.updateViewport();
    }
    new ResizeObserver(refreshViewport).observe(viewport);
    boardView.initialize(32);
    boardView.fitBoard();

    const pan = createTouchPan(viewport,() => {},boardView.pinch);
    function down(event) {
        if (event.pointerType !== 'touch') { pan.reset(); return; }
        event.target.setPointerCapture(event.pointerId);
        pan.down(event,true);
    }
    grid.addEventListener('pointerdown',down);
    grid.addEventListener('pointermove',pan.move);
    for (const event of ['pointerup','pointercancel','lostpointercapture']) grid.addEventListener(event,pan.end);
    grid.addEventListener('click',event => {
        if (event.detail && pan.suppressesClick()) {
            event.preventDefault();
            event.stopPropagation();
        }
    },true);
    return {cells,buttons,values:new Map(),minimap,minimapCells,refreshViewport};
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
        setupGameArrows(tray,buttons,jewelTrayColumns);
        return context.jewelView = setupJewelViewport(context,{grid,cells,viewport,tray,buttons});
    }
    function act(area,index) {
        const state = context.state;
        const current = state.selection;
        if (current?.area === area && current.indices.includes(index)) {
            state.selection = null;
            context.update({persist:false});
            return;
        }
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
            state.selection = next;
            context.message('');
            context.update({persist:false});
        }
    }
    function colorLabel(color) {
        return color === context.background ? '背景色' : '色 ' + paletteSymbol(color,0);
    }
    function paint(element,color,base) {
        const display = value => value === context.background ? 0 : value;
        gameColor(element,context.problem,display(base));
        element.classList.toggle('jewel-empty',!color);
        const chip = document.createElement('span');
        chip.className = color ? 'jewel-chip' : 'jewel-socket';
        if (color) gameColor(chip,context.problem,display(color));
        if (showSymbols && (color || base)) chip.textContent = paletteSymbol(color || base,0);
        chip.setAttribute('aria-hidden','true');
        element.replaceChildren(chip);
    }
    const trayCapacity = jewelTrayCapacity(context,state);
    const selected = new Set(state.selection?.indices);
    const marked = [];
    function draw(element,area,i,color,base) {
        const playing = state.selection?.area === area && selected.has(i);
        const fixed = area === 'board' && color === base;
        const locked = area === 'tray' && i >= trayCapacity;
        const name = element.dataset.focus;
        const old = view.values.get(name);
        if (!old || old.color !== color || old.symbols !== showSymbols || old.locked !== locked) {
            paint(element,color,base);
            const position = area === 'board'
                ? (Math.floor(i/context.width)+1)+'行'+(i%context.width+1)+'列、土台 '+colorLabel(base)
                : (i+1)+'枠目';
            const contents = locked ? '未解放' : color ? colorLabel(color) : '空き';
            element.classList.toggle('jewel-locked',locked);
            element.setAttribute('aria-label',position+'、'+contents+(fixed ? '、固定済み' : ''));
            element.setAttribute('aria-disabled',String(fixed || locked));
        }
        if (!old || old.playing !== playing) element.setAttribute('aria-pressed',String(playing));
        if (!old || old.color !== color || old.symbols !== showSymbols || old.playing !== playing || old.locked !== locked) {
            view.values.set(name,{color,symbols:showSymbols,playing,locked});
        }
        if (!old) element.onclick = () => act(area,i);
        if (playing) marked.push(element);
    }
    view.cells.forEach((cell,i) => {
        draw(cell,'board',i,state.board[i],target[i]);
        view.minimapCells[Math.floor(i/context.width)][i%context.width] = state.board[i] || -1;
    });
    view.minimap.repaint();
    view.buttons.forEach((cell,i) => draw(cell,'tray',i,state.tray[i],0));
    body.onkeydown = event => {
        if (!event.defaultPrevented && event.key === 'Escape' && state.selection) {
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

imageGames.set('pixel-jewel',{
    name:'Pixel Jewel', persistentBoard:true, symbolSettings:true, confirmSaveReplacement:false,
    colors:15, storageVersion:2,
    howTo:[
        '色が合っていないジュエルを押すと、上下左右と斜めにつながる同じ色のジュエルをまとめて選べます。選んだジュエルをもう一度押すと選択を解除できます。',
        '下の置き場の空き枠か、盤面にある同じ色の空いた土台を押すと、空きの数だけ移せます。正しくはまったジュエルは固定されます。',
        'ある色の土台をすべて埋めると、置き場が4枠ずつ、最大30枠まで増えます。開始時は10枠で、未完成の色が5色より少ない問題では最初からその分多く使えます。',
        'すべての土台に正しい色のジュエルをはめるとクリアです。',
    ],
    howToNote:'盤面はピンチや「＋」「−」で拡大・縮小できます。',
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
    options:context => ({board:context.initialBoard,slots:jewelSlots}),
    restore:context => { context.state.selection = null; groupJewelTray(context.state.tray); },
    valid:validJewels,
    render:renderJewels,
    result:context => jewelSolved(context,context.state) ? ['クリア！',[gamePicture(context)]] : null,
});
