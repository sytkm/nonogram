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
    const groups = [];
    const owner = Array(pixels.length).fill(-1);
    // 36マスで探索を区切るため、実際に採用したマスだけに所属先を記録する。
    for (let start = 0; start < pixels.length; start++) {
        const color = pixels[start];
        if (!color || owner[start] !== -1) continue;
        const cells = connectedCells(start,width,height,i => owner[i] === -1 && pixels[i] === color,false,36);
        cells.forEach(i => { owner[i] = groups.length; });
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
    canvas.dataset.pieceLeft = x;
    canvas.dataset.pieceTop = y;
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

function pieceCanvasScale(width,height,showSymbols) {
    return showSymbols ? Math.max(1,Math.floor(Math.min(20,Math.sqrt(4_000_000 / (width * height))))) : 1;
}

function createPieceBitmap(grid,width,height,palette) {
    const fills = palette.map(rgb => 'rgb(' + rgb.join(',') + ')');
    const inks = palette.map(rgb => chooseTextColor(...rgb));
    let tiles, tilesAcross, side, scale;
    function reset(showSymbols) {
        scale = pieceCanvasScale(width,height,showSymbols);
        // A very long board can exceed a browser's maximum canvas dimension.
        side = Math.floor(2048 / scale);
        tilesAcross = Math.ceil(width / side);
        tiles = [];
        const fragment = document.createDocumentFragment();
        for (let y = 0; y < height; y += side) {
            for (let x = 0; x < width; x += side) {
                const columns = Math.min(side,width-x);
                const rows = Math.min(side,height-y);
                const canvas = document.createElement('canvas');
                canvas.className = 'piece-bitmap';
                canvas.setAttribute('aria-hidden','true');
                canvas.width = columns * scale;
                canvas.height = rows * scale;
                Object.assign(canvas.style,{
                    left:x / width * 100 + '%', top:y / height * 100 + '%',
                    width:columns / width * 100 + '%', height:rows / height * 100 + '%',
                });
                const draw = canvas.getContext('2d');
                draw.scale(scale,scale);
                if (scale >= 8) {
                    draw.font = '.65px system-ui';
                    draw.textAlign = 'center';
                    draw.textBaseline = 'middle';
                }
                tiles.push(draw);
                fragment.append(canvas);
            }
        }
        grid.prepend(fragment);
    }
    function clear() {
        for (const tile of tiles ?? []) tile.canvas.remove();
    }
    function paint(index,color,showNumber) {
        const x = index % width;
        const y = Math.floor(index / width);
        const tile = tiles[Math.floor(y / side) * tilesAcross + Math.floor(x / side)];
        const left = x % side;
        const top = y % side;
        tile.fillStyle = fills[color];
        tile.fillRect(left,top,1,1);
        if (showNumber && scale >= 8) {
            tile.fillStyle = inks[color];
            tile.fillText(String(color),left + .5,top + .5,.94);
        }
    }
    return {reset,clear,paint};
}

function pictureDropCell({width,height,holes,signatures,state},piece,x,y,cellWidth,cellHeight) {
    if (!cellWidth || !cellHeight) return -1;
    const correct = index => {
        const hole = holes[index];
        return hole >= 0 && state.placed[hole] === null && signatures[hole] === signatures[piece];
    };
    const column = Math.floor(x / cellWidth);
    const row = Math.floor(y / cellHeight);
    const direct = row * width + column;
    if (column >= 0 && column < width && row >= 0 && row < height && correct(direct)) return direct;

    const tolerance = 8;
    let candidate = -1;
    for (let r = Math.max(0,Math.ceil((y-tolerance) / cellHeight)-1);
        r <= Math.min(height-1,Math.floor((y+tolerance) / cellHeight)); r++) {
        for (let c = Math.max(0,Math.ceil((x-tolerance) / cellWidth)-1);
            c <= Math.min(width-1,Math.floor((x+tolerance) / cellWidth)); c++) {
            const index = r * width + c;
            if (!correct(index)) continue;
            if (candidate >= 0 && holes[candidate] !== holes[index]) return -1;
            candidate = index;
        }
    }
    return candidate;
}

function createPieceView(context) {
    const {width,height,pixels,holes,pieces,signatures,body} = context;
    const grid = document.createElement('div');
    grid.className = 'piece-grid';
    grid.setAttribute('role','grid');
    grid.setAttribute('aria-label','ピースの配置先');
    grid.setAttribute('aria-rowcount',height);
    grid.setAttribute('aria-colcount',width);
    grid.setAttribute('aria-activedescendant','piece-board-cursor');
    grid.tabIndex = 0;
    const cursor = document.createElement('div');
    cursor.className = 'piece-board-cursor';
    cursor.setAttribute('role','row');
    const activeCell = document.createElement('span');
    activeCell.id = 'piece-board-cursor';
    activeCell.setAttribute('role','gridcell');
    cursor.append(activeCell);
    grid.append(cursor);
    const cursorStatus = document.createElement('span');
    cursorStatus.className = 'extra-visually-hidden';
    cursorStatus.setAttribute('aria-live','polite');

    const viewport = document.createElement('div');
    viewport.className = 'extra-board-window piece-board-window';
    viewport.append(grid);
    const minimapCells = Array.from({length:height},() => Array(width).fill(0));
    const holeColor = context.problem.palette.length;
    const palette = [[255,255,255],...context.problem.palette.slice(1),[25,44,77]];
    const bitmap = createPieceBitmap(grid,width,height,palette);
    const count = document.createElement('p');
    const tray = document.createElement('div');
    tray.className = 'extra-tray piece-tray';
    tray.setAttribute('role','group');
    tray.setAttribute('aria-label','未配置のピース');
    const trayNavigation = document.createElement('div');
    trayNavigation.className = 'toolbar-group';
    const previous = gameButton('前のピース',() => tray.scrollBy({left:-Math.max(70,tray.clientWidth-70)}));
    const next = gameButton('次のピース',() => tray.scrollBy({left:Math.max(70,tray.clientWidth-70)}));
    trayNavigation.append(previous,next);

    const buttons = new Map();
    let boardViewport, renderedState, symbols, focusedIndex = 0, remaining, cancelDrag;
    let navigationFrame = null;
    function refreshNavigation() {
        if (navigationFrame !== null) return;
        navigationFrame = requestAnimationFrame(() => {
            navigationFrame = null;
            trayNavigation.hidden = tray.scrollWidth <= tray.clientWidth + 1;
            previous.disabled = tray.scrollLeft <= 1;
            next.disabled = tray.scrollLeft + tray.clientWidth >= tray.scrollWidth - 1;
        });
    }
    tray.onscroll = refreshNavigation;
    new ResizeObserver(refreshNavigation).observe(tray);
    function select(id) {
        buttons.get(context.state.selected)?.setAttribute('aria-pressed','false');
        context.state.selected = id;
        buttons.get(id)?.setAttribute('aria-pressed','true');
    }
    function paintCell(index) {
        const hole = holes[index];
        const waiting = hole >= 0 && context.state.placed[hole] === null;
        const color = waiting ? holeColor : pixels[index];
        bitmap.paint(index,color,symbols && hole >= 0 && !waiting);
        minimapCells[Math.floor(index / width)][index % width] = color;
    }
    function updateCursor(scroll = false) {
        const row = Math.floor(focusedIndex / width);
        const column = focusedIndex % width;
        const hole = holes[focusedIndex];
        const label = hole < 0 ? '背景' : context.state.placed[hole] === null
            ? '未配置' : '配置済み、色' + pixels[focusedIndex];
        cursor.setAttribute('aria-rowindex',row + 1);
        activeCell.setAttribute('aria-colindex',column + 1);
        const description = (row + 1) + '行、' + (column + 1) + '列、' + label;
        activeCell.setAttribute('aria-label',description);
        cursor.style.left = column / width * 100 + '%';
        cursor.style.top = row / height * 100 + '%';
        cursor.style.width = 100 / width + '%';
        cursor.style.height = 100 / height + '%';
        if (scroll) {
            boardViewport.scrollCellIntoView(row,column);
            cursorStatus.textContent = description;
        }
    }
    function place(index) {
        const {state} = context;
        const selected = state.selected;
        const hole = holes[index];
        if (!context.active || selected === null || !(hole >= 0) || state.placed[hole] !== null) return;
        if (signatures[hole] !== signatures[selected]) {
            context.message('ピースが合いません。別の位置を選んでください。');
            return;
        }
        state.placed[hole] = selected;
        select(null);
        remaining--;
        const button = buttons.get(selected);
        const successor = button.nextElementSibling ?? button.previousElementSibling;
        button.remove();
        buttons.delete(selected);
        count.textContent = '残り ' + remaining + ' 個';
        for (const cell of pieces[hole]) paintCell(cell);
        updateCursor();
        refreshNavigation();
        boardViewport.minimap.repaint();
        playBoardPaintSound(() => boardSetting('pieceSound'),{sound:'piece'});
        context.message('');
        context.advanceClock(remaining === 0);
        context.update({render:false});
        if (remaining === 0) context.complete('クリア！',pieceResult(context));
        else focusTray(successor);
    }

    function focusTray(button) {
        if (!button) return;
        tray.querySelector('[tabindex="0"]')?.setAttribute('tabindex','-1');
        button.tabIndex = 0;
        button.focus({preventScroll:true});
        const view = tray.getBoundingClientRect();
        const rect = button.getBoundingClientRect();
        if (rect.left < view.left) tray.scrollLeft += rect.left - view.left - 4;
        else if (rect.right > view.right) tray.scrollLeft += rect.right - view.right + 4;
    }
    tray.onkeydown = event => {
        const sibling = event.key === 'ArrowLeft' ? event.target.previousElementSibling
            : event.key === 'ArrowRight' ? event.target.nextElementSibling : null;
        if (sibling) { event.preventDefault(); focusTray(sibling); }
    };
    grid.onkeydown = event => {
        const row = Math.floor(focusedIndex / width), column = focusedIndex % width;
        const move = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
        if (move) {
            event.preventDefault();
            const x = column + move[0], y = row + move[1];
            if (x >= 0 && x < width && y >= 0 && y < height) {
                focusedIndex = y * width + x;
                updateCursor(true);
            }
        } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            place(focusedIndex);
        }
    };
    grid.onclick = event => {
        const bounds = grid.getBoundingClientRect();
        const x = Math.floor((event.clientX-bounds.left) * width / bounds.width);
        const y = Math.floor((event.clientY-bounds.top) * height / bounds.height);
        if (x >= 0 && x < width && y >= 0 && y < height) {
            focusedIndex = y * width + x;
            updateCursor();
            place(focusedIndex);
        }
    };
    body.onkeydown = event => { if (!event.defaultPrevented && event.key === 'Escape') select(null); };

    boardViewport = setupImageGameViewport(context,{grid,viewport,minimapCells,palette,allowSubpixelFit:true});
    const shelf = document.createElement('div');
    shelf.className = 'piece-shelf';
    shelf.append(count,tray,trayNavigation);
    body.append(cursorStatus,shelf);

    function startDrag(event,id,button,icon) {
        if (event.button !== 0 || !event.isPrimary || !context.active) return;
        cancelDrag?.();
        const pointerId = event.pointerId;
        const {clientX:startX,clientY:startY} = event;
        const touch = event.pointerType === 'touch';
        const scale = Number(icon.dataset.cellScale);
        const columns = icon.width / scale, rows = icon.height / scale;
        let ghost, frame = null, latest, priorWidth, priorHeight;
        let anchorX, anchorY;

        function position(pointer) {
            const bounds = grid.getBoundingClientRect();
            const windowBounds = viewport.getBoundingClientRect();
            const cellWidth = bounds.width / width;
            const cellHeight = bounds.height / height;
            const x = pointer.clientX, y = pointer.clientY;
            const inside = x >= windowBounds.left && x <= Math.min(windowBounds.right,bounds.right) &&
                y >= windowBounds.top && y <= Math.min(windowBounds.bottom,bounds.bottom);
            const ghostWidth = touch || inside ? columns * cellWidth : '';
            const ghostHeight = touch || inside ? rows * cellHeight : '';
            if (!touch) return {left:x,top:y,x,y,bounds,windowBounds,cellWidth,cellHeight,ghostWidth,ghostHeight};
            const placeAxis = (point,size,limit) => {
                const before = point - size - 16;
                if (before >= 0) return before;
                if (point + 16 + size <= limit) return point + 16;
                return size <= limit ? 0 : point - size / 2;
            };
            const left = placeAxis(x,ghostWidth,document.documentElement.clientWidth);
            const top = placeAxis(y,ghostHeight,document.documentElement.clientHeight);
            return {left,top,x:left + anchorX * cellWidth,y:top + anchorY * cellHeight,
                bounds,windowBounds,cellWidth,cellHeight,ghostWidth,ghostHeight};
        }
        function drawGhost() {
            frame = null;
            if (!ghost) {
                ghost = icon.cloneNode();
                ghost.getContext('2d').drawImage(icon,0,0);
                ghost.className = 'piece-ghost';
                if (touch) {
                    const indices = pieces[id];
                    const x = Number(icon.dataset.pieceLeft), y = Number(icon.dataset.pieceTop);
                    let best = Infinity;
                    for (const index of indices) {
                        const across = index % width - x + .5, down = Math.floor(index / width) - y + .5;
                        const distance = (across-columns/2) ** 2 + (down-rows/2) ** 2;
                        if (distance < best) { best = distance; anchorX = across; anchorY = down; }
                    }
                }
                document.body.append(ghost);
                select(id);
            }
            const {left,top,ghostWidth,ghostHeight} = position(latest);
            if (ghostWidth !== priorWidth) ghost.style.width = ghostWidth === '' ? '' : ghostWidth + 'px';
            if (ghostHeight !== priorHeight) ghost.style.height = ghostHeight === '' ? '' : ghostHeight + 'px';
            priorWidth = ghostWidth;
            priorHeight = ghostHeight;
            ghost.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)' +
                (touch ? '' : ' translate(-50%,-50%)');
        }
        function cleanup() {
            if (frame !== null) cancelAnimationFrame(frame);
            ghost?.remove();
            cancelDrag = null;
            document.removeEventListener('pointermove',move,true);
            document.removeEventListener('pointerup',drop,true);
            document.removeEventListener('pointercancel',cancel,true);
            button.removeEventListener('lostpointercapture',cancel);
            window.removeEventListener('blur',cleanup);
        }
        function cancel(pointer) { if (pointer.pointerId === pointerId) cleanup(); }
        function move(pointer) {
            if (pointer.pointerId !== pointerId ||
                (!latest && Math.hypot(pointer.clientX-startX,pointer.clientY-startY) < 8)) return;
            latest = pointer;
            if (frame === null) frame = requestAnimationFrame(drawGhost);
        }
        function drop(pointer) {
            if (pointer.pointerId !== pointerId) return;
            if (!latest) { cleanup(); return; }
            if (!ghost) {
                cancelAnimationFrame(frame);
                latest = pointer;
                drawGhost();
            }
            const {x,y,bounds,windowBounds,cellWidth,cellHeight} = position(pointer);
            cleanup();
            button.dataset.dropped = '';
            setTimeout(() => { delete button.dataset.dropped; },0);
            if (!context.active || x < windowBounds.left-8 || x > windowBounds.right+8 ||
                y < windowBounds.top-8 || y > windowBounds.bottom+8 ||
                x < bounds.left-8 || x > bounds.right+8 || y < bounds.top-8 || y > bounds.bottom+8) return;
            const index = pictureDropCell(context,id,x-bounds.left,y-bounds.top,cellWidth,cellHeight);
            if (index >= 0) place(index);
            else context.message('ピースが合いません。別の位置を選んでください。');
        }
        button.setPointerCapture(pointerId);
        cancelDrag = cleanup;
        document.addEventListener('pointermove',move,true);
        document.addEventListener('pointerup',drop,true);
        document.addEventListener('pointercancel',cancel,true);
        button.addEventListener('lostpointercapture',cancel);
        window.addEventListener('blur',cleanup);
    }

    function render() {
        const {state} = context;
        const showSymbols = boardSetting('showSymbols');
        if (state === renderedState && showSymbols === symbols) return;
        cancelDrag?.();
        symbols = showSymbols;
        renderedState = state;
        bitmap.clear();
        bitmap.reset(symbols);
        for (let index = 0; index < pixels.length; index++) paintCell(index);
        const placed = new Set(state.placed);
        placed.delete(null);
        remaining = pieces.length - placed.size;
        count.textContent = '残り ' + remaining + ' 個';
        if (placed.has(state.selected)) state.selected = null;
        const scroll = tray.scrollLeft;
        const focused = document.activeElement;
        const previousTab = tray.querySelector('[tabindex="0"]')?.dataset.piece;
        const fragment = document.createDocumentFragment();
        buttons.clear();
        for (const id of state.trayOrder) {
            if (placed.has(id)) continue;
            const button = gameButton('',() => {
                if (!('dropped' in button.dataset)) select(state.selected === id ? null : id);
            });
            button.dataset.piece = id;
            button.setAttribute('aria-label','ピース ' + (id+1) + '、' + pieces[id].length + ' マス');
            button.setAttribute('aria-pressed',String(state.selected === id));
            button.tabIndex = -1;
            const icon = pieceIcon(context,pieces[id]);
            button.append(icon);
            button.onpointerdown = event => startDrag(event,id,button,icon);
            buttons.set(id,button);
            fragment.append(button);
        }
        tray.replaceChildren(fragment);
        const tab = buttons.get(Number(previousTab)) ?? tray.firstElementChild;
        if (tab) {
            tab.tabIndex = 0;
            if (previousTab !== undefined && focused?.dataset.piece === previousTab) tab.focus({preventScroll:true});
        }
        tray.scrollLeft = scroll;
        updateCursor();
        refreshNavigation();
        boardViewport.minimap.repaint();
    }
    return {render,cancel:() => cancelDrag?.()};
}

function renderPieces(context) {
    (context.pieceView ??= createPieceView(context)).render();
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
        '下の置き場でピースを選び、盤面の紺色の部分を押します。',
        'ドラッグでも置けます。指で動かすときは、画面に見えているピースを紺色の部分に重ねて離します。',
        '正しい位置にはまったピースは動かせません。すべてのピースをはめるとクリアです。',
    ],
    howToNote:'はじめは盤面全体が見える大きさで表示されます。ピンチや「＋」「−」で拡大・縮小でき、ミニマップで表示範囲を移動できます。',
    useSourceImage:true, persistentBoard:true,
    cleanup:context => context.pieceView?.cancel(),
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
