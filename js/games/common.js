// 共通の画素データと、遊び方別の保存・共有を扱う。
const imageGames = new Map();
const gameKey = id => 'nonogram:game:' + id + ':v' + (imageGames.get(id)?.storageVersion ?? 1);
const gameDraftKey = id => gameKey(id) + ':draft';
const gameSharePrefix = extraGameSharePrefix;
const imageGameSideLimit = 100;
const byId = id => document.getElementById(id);

function gameButton(text, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action-link';
    button.textContent = text;
    button.onclick = action;
    return button;
}

function gridNeighbors(index, width, height, diagonal = false) {
    const x = index % width, y = Math.floor(index / width);
    const neighbors = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || (!diagonal && dx && dy)) continue;
        if (x+dx >= 0 && x+dx < width && y+dy >= 0 && y+dy < height) {
            neighbors.push((y+dy)*width+x+dx);
        }
    }
    return neighbors;
}

// 起点から近い順。同じ距離では、上の行、左の列を優先する。
function connectedCells(start, width, height, allowed, diagonal = false, maxCells = Infinity) {
    if (!allowed(start)) return [];
    const seen = new Set([start]), result = [];
    let layer = [start];
    while (layer.length) {
        for (const index of layer) {
            result.push(index);
            if (result.length === maxCells) return result;
        }
        const next = [];
        for (const index of layer) for (const neighbor of gridNeighbors(index, width, height, diagonal)) {
            if (seen.has(neighbor) || !allowed(neighbor)) continue;
            seen.add(neighbor);
            next.push(neighbor);
        }
        layer = next.sort((a,b) => a-b);
    }
    return result;
}

function buildGameProblem(game, source, options) {
    if (!game.normalizeProblem && (!source || !isValidSharedPuzzle(source, false))) {
        throw Error('画像のデータを読み直してください。');
    }
    const problem = (game.normalizeProblem ?? normalizePuzzlePalette)(source);
    const width = problem.matrix[0].length, height = problem.matrix.length;
    if (!game.normalizeProblem && (Math.max(width, height) > imageGameSideLimit || problem.palette.length - 1 > game.colors)) {
        throw Error('この遊び方は縦・横とも' + imageGameSideLimit + 'マス・塗る色' + game.colors + '色までです。「色とマス数」で調整してください。');
    }
    if (!game.normalizeProblem && problem.palette.length === 1) {
        throw Error('遊べるマスがありません。画像や変換条件を選び直してください。');
    }
    const pixels = problem.matrix.flat();
    return { problem, width, height, pixels, ...game.prepare(pixels, width, height, options) };
}

function gameBoard(context, label) {
    const grid = document.createElement('div');
    grid.className = 'extra-grid';
    grid.style.setProperty('--columns', context.width);
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', label);
    const cells = Array.from({length:context.pixels.length}, (_, index) => {
        const cell = gameButton('', null);
        cell.className = 'extra-cell';
        cell.dataset.focus = 'cell-' + index;
        grid.append(cell);
        return cell;
    });
    setupGameArrows(grid, cells, context.width);
    return {grid, cells};
}

function setupGameArrows(group, items, columns = 1) {
    if (!items.length) return;
    let current = Math.max(0, items.findIndex(item => item.dataset.focus === document.activeElement?.dataset.focus));
    items.forEach((item, i) => {
        item.tabIndex = i === current ? 0 : -1;
        item.onfocus = () => {
            items[current].tabIndex = -1;
            current = i;
            item.tabIndex = 0;
        };
    });
    group.onkeydown = event => {
        const delta = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[event.key];
        if (!delta) return;
        if (columns > 1 && (event.key === 'ArrowLeft' && current%columns === 0 ||
            event.key === 'ArrowRight' && current%columns === columns-1)) return;
        const next = items[current+delta];
        if (next) { event.preventDefault(); next.focus(); }
    };
}

function gameColor(element, puzzle, color) {
    const rgb = puzzle.palette[color];
    element.style.setProperty('--cell', color && rgb ? 'rgb(' + rgb.join(',') + ')' : 'var(--ui-paper)');
    element.style.setProperty('--cell-ink', color && rgb ? chooseTextColor(...rgb) : 'var(--ui-ink)');
}

function setGameCell(cell, context, index, color, note = '', showColor = true) {
    const position = (Math.floor(index / context.width)+1) + '行' + (index%context.width+1) + '列';
    gameColor(cell, context.problem, color);
    cell.textContent = showColor && color && boardSetting('showSymbols') ? color : '';
    cell.setAttribute('aria-label', [position, showColor ? (color ? '色' + color : '空白') : '', note].filter(Boolean).join('、'));
}

function gamePicture(context, pixels = context.pixels) {
    const canvas = document.createElement('canvas');
    canvas.width = context.width;
    canvas.height = context.height;
    canvas.className = 'extra-picture';
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label','完成画像');
    const drawing = canvas.getContext('2d');
    pixels.forEach((color,index) => {
        if (!color) return;
        drawing.fillStyle = 'rgb(' + context.problem.palette[color].join(',') + ')';
        drawing.fillRect(index%context.width, Math.floor(index/context.width), 1, 1);
    });
    return canvas;
}

function gameShareURL(url, id, problem, options) {
    // encodePuzzleShare はクエリを消すため、遊び方は共有データにも含める。
    return encodePuzzleShare(url, gameSharePrefix, {version:1,id,problem,options});
}
async function copyGameLink(url, id, problem, options, fallback, field, message) {
    fallback.hidden = true;
    try {
        const link = await gameShareURL(url,id,problem,options);
        if (!link) return message('共有リンクが長すぎます。画像の色やマス数を減らしてください。');
        try {
            await navigator.clipboard.writeText(link);
            message('共有リンクをコピーしました。');
        } catch {
            fallback.hidden = false;
            field.value = link;
            field.focus();
            field.select();
            message('表示されたリンクをコピーしてください。');
        }
    } catch {
        message('このブラウザでは共有リンクを作れませんでした。');
    }
}

function sampleImage(rows) {
    return {
        matrix: rows.map(row => Array.from(row, Number)),
        palette: [[255,255,255],[173,48,36],[49,94,160],[61,122,77],[227,176,47]],
        blank: 0,
    };
}

function setupImageGameViewport(context,{grid,viewport,minimapCells,palette,compact,allowSubpixelFit = false}) {
    const stage = document.createElement('div');
    stage.className = 'image-game-board-stage';
    viewport.style.setProperty('--game-rows',context.height);
    const controls = byId('image-game-zoom').content.cloneNode(true);
    const panel = controls.querySelector('#board-minimap');
    stage.append(viewport,panel);
    context.body.append(stage,controls);
    let minimap;
    const boardView = createBoardViewport({
        viewport,canvas:grid,columns:context.width,rows:context.height,leftClueCount:0,topClueCount:0,
        shouldStickClues:() => false,beforeResize:() => {},
        allowSubpixelFit,
        redraw:() => compact?.(boardView.cellSize),
        afterResize:() => minimap?.updateViewport(),
    });
    minimap = createBoardMinimap({cells:minimapCells,palette,blank:0,viewport,leftClueCount:0,topClueCount:0,boardView});
    viewport.addEventListener('scroll',minimap.updateViewport);
    function refreshViewport() {
        if (!viewport.clientWidth || !viewport.clientHeight) return;
        if (allowSubpixelFit) boardView.refitIfFitted();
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
    return context.boardViewport = {minimap,refreshViewport,fit:boardView.fitBoard,scrollCellIntoView:boardView.scrollCellIntoView};
}
