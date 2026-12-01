const minPiecePixels = 20;
const maxPieceGap = 5;

function pictureGapNeighbors(index,pixels,width,height,maxGap = maxPieceGap) {
    const x = index % width, y = Math.floor(index / width);
    const neighbors = [];
    for (const [dx,dy] of [[0,-1],[-1,0],[1,0],[0,1]]) {
        for (let distance = 1; distance <= maxGap + 1; distance++) {
            const nextX = x + distance * dx, nextY = y + distance * dy;
            if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= height) break;
            const next = nextY * width + nextX;
            if (!pixels[next]) continue;
            if (distance > 1) neighbors.push({index:next,gap:distance-1});
            break;
        }
    }
    return neighbors;
}

function pictureNeighbors(index,pixels,width,height) {
    return [...gridNeighbors(index,width,height).filter(i => pixels[i]),
        ...pictureGapNeighbors(index,pixels,width,height).map(next => next.index)];
}

function splitPicture(pixels, width, height) {
    const pending = new Set(pixels.flatMap((color,i) => color ? [i] : []));
    const groups = [];
    const owner = Array(pixels.length).fill(-1);
    while (pending.size) {
        const start = pending.values().next().value;
        const cells = connectedCells(start,width,height,i => pending.has(i) && pixels[i] === pixels[start],false,36);
        cells.forEach(i => { pending.delete(i); owner[i] = groups.length; });
        groups.push(cells);
    }
    function join(from,to) {
        groups[to].push(...groups[from]);
        for (const i of groups[from]) owner[i] = to;
        groups[from] = [];
    }
    for (let g = 0; g < groups.length; g++) {
        const cells = groups[g];
        if (!cells.length || cells.length >= minPiecePixels) continue;
        const borders = new Map();
        for (const i of cells) for (const j of gridNeighbors(i,width,height)) {
            const other = owner[j];
            if (other < 0 || other === g) continue;
            borders.set(other, (borders.get(other) ?? 0) + (pixels[i] === pixels[j] ? 2 : 1));
        }
        const target = [...borders].sort((a,b) => b[1]-a[1] || groups[a[0]].length-groups[b[0]].length || a[0]-b[0])[0]?.[0];
        if (target !== undefined) join(g,target);
    }
    for (let g = 0; g < groups.length; g++) {
        const cells = groups[g];
        const across = new Set(cells.flatMap(i => pictureGapNeighbors(i,pixels,width,height,1)).map(next => owner[next.index]));
        const adjacent = new Set(cells.flatMap(i => gridNeighbors(i,width,height)).map(i => owner[i]));
        for (const other of across) {
            if (other !== g && !adjacent.has(other)) join(other,g);
        }
    }
    for (let g = 0; g < groups.length; g++) {
        const cells = groups[g];
        if (!cells.length || cells.length >= minPiecePixels) continue;
        const gaps = new Map();
        for (const i of cells) for (const {index,gap} of pictureGapNeighbors(i,pixels,width,height)) {
            const other = owner[index];
            if (other !== g && gap < (gaps.get(other) ?? Infinity)) gaps.set(other,gap);
        }
        const target = [...gaps].sort((a,b) => a[1]-b[1] || groups[a[0]].length-groups[b[0]].length || a[0]-b[0])[0]?.[0];
        if (target !== undefined) join(g,target);
    }
    return groups.filter(cells => cells.length).map(cells => cells.sort((a,b) => a-b));
}

function pieceSignature(pixels, width, indices) {
    const x = Math.min(...indices.map(i => i%width));
    const y = Math.floor(indices[0]/width);
    return indices.map(i => [i%width-x,Math.floor(i/width)-y,pixels[i]].join(':')).join(',');
}

function preparePicturePieces(pixels,width,height,options) {
    const pieces = options?.pieces ?? splitPicture(pixels,width,height);
    const seen = new Set();
    if (!Array.isArray(pieces) || !pieces.length) throw Error('ピースを作れる画像を選んでください。');
    for (const cells of pieces) {
        if (!Array.isArray(cells) || !cells.length ||
            cells.some((i,n) => !Number.isInteger(i) || !pixels[i] || seen.has(i) || (n && cells[n-1] >= i))) {
            throw Error('ピースのデータが不正です。');
        }
        const members = new Set(cells);
        const reachable = new Set([cells[0]]);
        for (const i of reachable) {
            for (const j of pictureNeighbors(i,pixels,width,height)) {
                if (members.has(j)) reachable.add(j);
            }
        }
        if (reachable.size !== cells.length) throw Error('ピースの形が不正です。');
        // 保存・共有された分割は従来の10マス基準でも復元する。
        if (cells.length < (options?.pieces ? 10 : minPiecePixels) &&
            cells.some(i => gridNeighbors(i,width,height).some(j => pixels[j] && !members.has(j)))) {
            throw Error('他のピースと接している小さなピースをまとめられません。');
        }
        cells.forEach(i => seen.add(i));
    }
    if (seen.size !== pixels.filter(Boolean).length) throw Error('ピースに抜けがあるため開けません。');
    const holes = Array(pixels.length).fill(-1);
    pieces.forEach((cells,id) => cells.forEach(i => { holes[i] = id; }));
    return {pieces, holes, signatures:pieces.map(cells => pieceSignature(pixels,width,cells))};
}

function shufflePieceOrder(length,random = Math.random) {
    const order = Array.from({length},(_,id) => id);
    for (let i = order.length-1; i > 0; i--) {
        const j = Math.floor(random() * (i+1));
        [order[i],order[j]] = [order[j],order[i]];
    }
    return order;
}

function pieceIcon(context, cells) {
    const x = Math.min(...cells.map(i => i % context.width));
    const y = Math.floor(cells[0] / context.width);
    const canvas = document.createElement('canvas');
    const width = Math.max(...cells.map(i => i % context.width)) - x + 1;
    const height = Math.floor(cells.at(-1) / context.width) - y + 1;
    const showSymbols = boardSetting('showSymbols');
    const scale = showSymbols ? Math.max(1, Math.floor(Math.min(20, 4096 / Math.max(width, height),
        Math.sqrt(4_000_000 / (width * height))))) : 1;
    canvas.dataset.cellScale = scale;
    canvas.width = width * scale;
    canvas.height = height * scale;
    const draw = canvas.getContext('2d');
    draw.scale(scale, scale);
    draw.textAlign = 'center';
    draw.textBaseline = 'middle';
    draw.font = '0.65px system-ui';
    for (const i of cells) {
        const color = context.pixels[i];
        const rgb = context.problem.palette[color];
        const left = i % context.width - x;
        const top = Math.floor(i / context.width) - y;
        draw.fillStyle = 'rgb(' + rgb.join(',') + ')';
        draw.fillRect(left, top, 1, 1);
        if (showSymbols && scale >= 8) {
            draw.fillStyle = chooseTextColor(...rgb);
            draw.fillText(String(color), left + 0.5, top + 0.5, 0.94);
        }
    }
    return canvas;
}

function createPieceView(context) {
    const {grid,cells} = gameBoard(context,'ピースの配置先');
    grid.classList.add('piece-grid');
    grid.style.setProperty('--game-rows',context.height);
    for (const [index,cell] of cells.entries()) {
        cell.style.setProperty('--column',index % context.width);
        cell.style.setProperty('--row',Math.floor(index/context.width));
    }
    const viewport = document.createElement('div');
    viewport.className = 'extra-board-window piece-board-window';
    viewport.append(grid);
    const extras = document.createElement('div');
    const minimapCells = Array.from({length:context.height},() => Array(context.width).fill(0));
    const holeColor = context.problem.palette.length;
    const palette = [...context.problem.palette,[25,44,77]];
    const {minimap} = setupImageGameViewport(context,{grid,viewport,minimapCells,palette,allowSubpixelFit:true});
    context.body.append(extras);
    return {grid,cells,extras,minimap,minimapCells,holeColor};
}

function renderPieces(context) {
    const {state, body, pieces, holes, signatures} = context;
    const {grid,cells,extras,minimap,minimapCells,holeColor} = context.pieceView ??= createPieceView(context);
    const oldTrayScroll = extras.querySelector('.piece-tray')?.scrollLeft ?? 0;
    const tray = document.createElement('div');
    tray.className = 'extra-tray piece-tray';
    tray.setAttribute('role','group');
    tray.setAttribute('aria-label','未配置のピース');
    const count = document.createElement('p');
    const placed = new Set(state.placed);
    placed.delete(null);
    const remaining = pieces.length-placed.size;
    count.textContent = '残り ' + remaining + ' 個';
    let selected = placed.has(state.selected) ? null : state.selected;
    function highlight() {
        for (const item of tray.children) item.setAttribute('aria-pressed',String(Number(item.dataset.piece) === selected));
    }
    function select(id) { selected = id; state.selected = id; highlight(); }
    function place(index) {
        if (!context.active || selected === null || holes[index] < 0 || state.placed[holes[index]] !== null) return;
        const hole = holes[index];
        if (signatures[hole] !== signatures[selected]) {
            context.message('ピースが合いません。別の位置を選んでください。');
            return;
        }
        state.placed[hole] = selected;
        state.selected = null;
        playBoardPaintSound(() => boardSetting('pieceSound'),{sound:'piece'});
        context.message('');
        context.advanceClock(remaining === 1);
        context.update();
        if (remaining === 1) context.complete('クリア！', pieceResult(context));
        else body.querySelector('.piece-tray button')?.focus({preventScroll:true});
    }
    cells.forEach((cell,i) => {
        const hole = holes[i];
        const waiting = hole >= 0 && state.placed[hole] === null;
        setGameCell(cell,context,i,waiting ? 0 : context.pixels[i],hole < 0 ? '背景' : waiting ? '未配置' : '配置済み',!waiting);
        cell.classList.toggle('piece-hole',waiting);
        minimapCells[Math.floor(i/context.width)][i%context.width] = waiting ? holeColor : context.pixels[i];
        cell.dataset.cell = i;
        cell.onclick = () => place(i);
    });
    const buttons = [];
    state.trayOrder.forEach(id => {
        if (placed.has(id)) return;
        const indices = pieces[id];
        let suppressClick = false;
        const button = gameButton('', () => {
            if (!suppressClick) select(selected === id ? null : id);
        });
        button.setAttribute('aria-label','ピース ' + (id+1) + '、' + indices.length + ' マス');
        button.dataset.piece = id;
        button.dataset.focus = 'piece-' + id;
        button.append(pieceIcon(context,indices));
        button.onpointerdown = event => {
            if (event.button !== 0 || !event.isPrimary) return;
            const startX = event.clientX, startY = event.clientY;
            const pointerId = event.pointerId;
            const touch = event.pointerType === 'touch';
            let ghost;
            let touchAnchor;
            if (touch) {
                const left = Math.min(...indices.map(index => index % context.width));
                const top = Math.floor(indices[0] / context.width);
                const right = Math.max(...indices.map(index => index % context.width));
                const bottom = Math.floor(indices.at(-1) / context.width);
                const distance = index => Math.hypot(index % context.width - (left + right) / 2,
                    Math.floor(index / context.width) - (top + bottom) / 2);
                // 判定点は、中央に最も近い実際の塗りマスに置く。
                const center = indices.reduce((best, index) => distance(index) < distance(best) ? index : best);
                touchAnchor = {x:center % context.width - left + .5,y:Math.floor(center / context.width) - top + .5};
            }
            button.setPointerCapture(pointerId);

            function moveTouchGhost(pointer) {
                const bounds = grid.getBoundingClientRect();
                const cellWidth = bounds.width / context.width;
                const cellHeight = bounds.height / context.height;
                const scale = Number(ghost.dataset.cellScale);
                const width = ghost.width / scale * cellWidth;
                const height = ghost.height / scale * cellHeight;
                const viewport = document.documentElement;
                const placeAxis = (position, size, limit) => {
                    const before = position - size - 16;
                    if (before >= 0) return before;
                    if (position + 16 + size <= limit) return position + 16;
                    return size <= limit ? 0 : position - size / 2;
                };
                const left = placeAxis(pointer.clientX, width, viewport.clientWidth);
                const top = placeAxis(pointer.clientY, height, viewport.clientHeight);
                ghost.style.width = width + 'px';
                ghost.style.height = height + 'px';
                ghost.style.left = left + 'px';
                ghost.style.top = top + 'px';
                return {x:left + touchAnchor.x * cellWidth,y:top + touchAnchor.y * cellHeight};
            }
            function endDrag() {
                ghost?.remove();
                document.removeEventListener('pointermove',moveDrag,true);
                document.removeEventListener('pointerup',dropDrag,true);
                document.removeEventListener('pointercancel',cancelDrag,true);
                button.removeEventListener('lostpointercapture',cancelDrag);
                window.removeEventListener('blur',endDrag);
            }
            function cancelDrag(event) {
                if (event.pointerId === pointerId) endDrag();
            }
            function moveDrag(move) {
                if (move.pointerId !== pointerId || Math.hypot(move.clientX-startX,move.clientY-startY) < 8 && !ghost) return;
                if (!ghost) {
                    ghost = pieceIcon(context,indices);
                    ghost.className = touch ? 'piece-ghost piece-ghost-touch' : 'piece-ghost';
                    document.body.append(ghost);
                    select(id);
                }
                if (touch) { moveTouchGhost(move); return; }
                const overBoard = grid.contains(document.elementFromPoint(move.clientX,move.clientY));
                const bounds = grid.getBoundingClientRect();
                const scale = Number(ghost.dataset.cellScale);
                ghost.style.width = overBoard ? ghost.width / scale * bounds.width / context.width + 'px' : '';
                ghost.style.height = overBoard ? ghost.height / scale * bounds.height / context.height + 'px' : '';
                ghost.style.left = move.clientX + 'px';
                ghost.style.top = move.clientY + 'px';
            }
            function dropDrag(end) {
                if (end.pointerId !== pointerId) return;
                if (!ghost) { endDrag(); return; }
                const {x,y} = touch ? moveTouchGhost(end) : {x:end.clientX,y:end.clientY};
                endDrag();
                suppressClick = true;
                setTimeout(() => { suppressClick = false; },0);
                const cell = document.elementFromPoint(x,y)?.closest('.extra-cell');
                const hit = cell && grid.contains(cell) ? Number(cell.dataset.cell) : -1;
                const correct = index => holes[index] >= 0 && state.placed[holes[index]] === null &&
                    signatures[holes[index]] === signatures[id];
                if (correct(hit)) return place(hit);
                const bounds = grid.getBoundingClientRect();
                if (x < bounds.left-8 || x > bounds.right+8 ||
                    y < bounds.top-8 || y > bounds.bottom+8) return;
                const nearby = new Map();
                cells.forEach((target,index) => {
                    if (!correct(index)) return;
                    const rect = target.getBoundingClientRect();
                    if (x >= rect.left-8 && x <= rect.right+8 &&
                        y >= rect.top-8 && y <= rect.bottom+8) nearby.set(holes[index],index);
                });
                if (nearby.size === 1) place(nearby.values().next().value);
                else context.message('ピースが合いません。別の位置を選んでください。');
            }
            document.addEventListener('pointermove',moveDrag,true);
            document.addEventListener('pointerup',dropDrag,true);
            document.addEventListener('pointercancel',cancelDrag,true);
            button.addEventListener('lostpointercapture',cancelDrag);
            window.addEventListener('blur',endDrag);
        };
        buttons.push(button);
        tray.append(button);
    });
    setupGameArrows(tray,buttons);
    highlight();
    body.onkeydown = event => { if (!event.defaultPrevented && event.key === 'Escape') select(null); };
    const trayNavigation = document.createElement('div');
    trayNavigation.className = 'toolbar-group';
    const previous = gameButton('前のピース',() => tray.scrollBy({left:-Math.max(70,tray.clientWidth-70)}));
    const next = gameButton('次のピース',() => tray.scrollBy({left:Math.max(70,tray.clientWidth-70)}));
    trayNavigation.append(previous,next);
    function refreshNavigation() {
        trayNavigation.hidden = tray.scrollWidth <= tray.clientWidth + 1;
        previous.disabled = tray.scrollLeft <= 1;
        next.disabled = tray.scrollLeft + tray.clientWidth >= tray.scrollWidth - 1;
    }
    tray.onscroll = refreshNavigation;
    requestAnimationFrame(refreshNavigation);
    extras.replaceChildren(count,tray,trayNavigation);
    tray.scrollLeft = oldTrayScroll;
    minimap.repaint();
}

function pieceResult(context) {
    const image = gamePicture(context);
    const download = document.createElement('a');
    download.className = 'action-link';
    download.textContent = '完成画像を保存';
    download.href = image.toDataURL('image/png');
    download.download = 'picture-pieces.png';
    return [image,download];
}

imageGames.set('picture-pieces', {
    name:'絵合わせ', placementSound:true,
    howTo:[
        '下の置き場でピースを選び、盤面の紺色の部分を押します。ピースをドラッグして置くこともできます。',
        '正しい位置にはまったピースは固定されます。すべて置けばクリアです。',
    ],
    howToNote:'盤面は最初に全体を表示します。ピンチや「＋」「−」で拡大・縮小でき、ミニマップで表示範囲を移動できます。',
    useSourceImage:true, persistentBoard:true,
    afterReset:context => requestAnimationFrame(() => context.boardViewport?.fit()),
    normalizeProblem(source) {
        if (!source || !isValidPuzzleData(source)) throw Error('画像のデータを読み直してください。');
        return normalizePuzzlePalette(source);
    },
    // キノコの自作サンプル。
    sample:() => sampleImage([
        '0001111000',
        '0011111100',
        '0111111110',
        '0111111110',
        '0004444000',
        '0004444000',
        '0004444000',
        '0033333300',
        '0033333300',
        '0000000000',
    ]),
    prepare:preparePicturePieces,
    initial:context => ({placed:context.pieces.map(() => null),selected:null,trayOrder:shufflePieceOrder(context.pieces.length)}),
    restore(context) {
        if (context.state.trayOrder) return;
        context.state.trayOrder = shufflePieceOrder(context.pieces.length);
        context.update({render:false});
    },
    options:context => ({pieces:context.pieces}),
    valid(context,state) {
        if (!Array.isArray(state?.placed) || state.placed.length !== context.pieces.length) return false;
        const {trayOrder} = state;
        if (trayOrder !== undefined && (!Array.isArray(trayOrder) || trayOrder.length !== context.pieces.length ||
            new Set(trayOrder).size !== context.pieces.length ||
            trayOrder.some(id => !Number.isInteger(id) || !context.pieces[id]))) return false;
        const ids = state.placed.filter(id => id !== null);
        return (state.selected === null || Number.isInteger(state.selected) && context.pieces[state.selected] && !ids.includes(state.selected)) &&
            new Set(ids).size === ids.length && state.placed.every((id,hole) =>
            id === null || Number.isInteger(id) && context.signatures[id] === context.signatures[hole]);
    },
    result:context => context.state.placed.every(id => id !== null) ? ['クリア！',pieceResult(context)] : null,
    render:renderPieces,
});
