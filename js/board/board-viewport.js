/**
 * 表示倍率、スクロール、ポインター座標の変換を扱う。
 * 描画や入力の変更は呼び出し側が行う。倍率を変える前に入力を確定する。
 */
function createBoardViewport({
    viewport, canvas, columns, rows, leftClueCount, topClueCount,
    shouldStickClues, beforeResize, redraw, afterResize, allowSubpixelFit = false,
}) {
    const widthInCells = columns + leftClueCount;
    const heightInCells = rows + topClueCount;
    const standardCellSize = 44;
    const maxCellSize = 64;
    const zoomIn = document.getElementById('zoom-in');
    const zoomOut = document.getElementById('zoom-out');
    const zoomFit = document.getElementById('zoom-fit');
    const zoomStandard = document.getElementById('zoom-standard');
    const fit = () => {
        const size = Math.min(viewport.clientWidth / widthInCells, viewport.clientHeight / heightInCells);
        if (allowSubpixelFit && size > 0 && size < 1) return size;
        return Math.max(1, Math.min(maxCellSize, Math.floor(size)));
    };
    const minSize = () => allowSubpixelFit ? Math.min(1, fit()) : 1;
    const roundSize = (size, round = Math.round) => allowSubpixelFit && size < 1 ? size : round(size);
    let cellSize;
    let wheelSize;
    let fitted = false;

    function clueGutters(scrollLeft = viewport.scrollLeft, scrollTop = viewport.scrollTop) {
        return shouldStickClues()
            ? fixedClueGutters(scrollLeft, scrollTop, viewport.clientWidth,
                viewport.clientHeight, leftClueCount * cellSize, topClueCount * cellSize)
            : { left: 0, top: 0 };
    }

    function pointFor(event, painting = false) {
        const viewRect = viewport.getBoundingClientRect();
        const { left, top } = fixedClueHit(event.clientX - viewRect.left,
            event.clientY - viewRect.top, clueGutters());
        if (painting && (left || top)) return null;
        return boardPointAt(event.clientX - (left ? viewport.scrollLeft : 0),
            event.clientY - (top ? viewport.scrollTop : 0), canvas.getBoundingClientRect(),
            widthInCells, heightInCells, [leftClueCount, topClueCount]);
    }

    function scrollCellIntoView(row, column) {
        const x = (leftClueCount + column) * cellSize;
        const y = (topClueCount + row) * cellSize;
        const { left, top } = clueGutters();
        viewport.scrollLeft = Math.min(x - left, Math.max(viewport.scrollLeft, x + cellSize - viewport.clientWidth));
        viewport.scrollTop = Math.min(y - top, Math.max(viewport.scrollTop, y + cellSize - viewport.clientHeight));
    }

    /**
     * @param {number} row - 盤面上の行の位置（小数を含む）
     * @param {number} column - 盤面上の列の位置（小数を含む）
     */
    function centerOnCell(row, column) {
        const { clientWidth, clientHeight, scrollWidth, scrollHeight } = viewport;
        const left = (leftClueCount + column) * cellSize - clientWidth / 2;
        const top = (topClueCount + row) * cellSize - clientHeight / 2;
        const gutters = clueGutters(left, top);
        viewport.scrollLeft = Math.max(0, Math.min(scrollWidth - clientWidth, left - gutters.left / 2));
        viewport.scrollTop = Math.max(0, Math.min(scrollHeight - clientHeight, top - gutters.top / 2));
    }

    function scrollLineIntoView(axis, index) {
        const gutters = clueGutters();
        if (axis === 'row') {
            const top = (topClueCount + index) * cellSize;
            if (top < viewport.scrollTop + gutters.top || top + cellSize > viewport.scrollTop + viewport.clientHeight) {
                viewport.scrollTop = top - Math.max(0, (viewport.clientHeight - cellSize) / 2);
            }
        } else {
            const left = (leftClueCount + index) * cellSize;
            if (left < viewport.scrollLeft + gutters.left || left + cellSize > viewport.scrollLeft + viewport.clientWidth) {
                viewport.scrollLeft = left - Math.max(0, (viewport.clientWidth - cellSize) / 2);
            }
        }
    }

    function resizeBoard(nextSize, center, anchor) {
        fitted = false;
        beforeResize();
        const previousSize = cellSize;
        const oldX = viewport.scrollLeft + (anchor?.from.x ?? Math.min(viewport.clientWidth, canvas.clientWidth) / 2);
        const oldY = viewport.scrollTop + (anchor?.from.y ?? Math.min(viewport.clientHeight, canvas.clientHeight) / 2);
        cellSize = nextSize;
        wheelSize = nextSize;
        canvas.style.width = (widthInCells * cellSize) + 'px';
        canvas.style.height = (heightInCells * cellSize) + 'px';
        redraw();
        if (center && previousSize) {
            const ratio = cellSize / previousSize;
            viewport.scrollLeft = oldX * ratio - (anchor?.to.x ?? Math.min(viewport.clientWidth, canvas.clientWidth) / 2);
            viewport.scrollTop = oldY * ratio - (anchor?.to.y ?? Math.min(viewport.clientHeight, canvas.clientHeight) / 2);
        } else {
            viewport.scrollLeft = 0;
            viewport.scrollTop = 0;
        }
        afterResize();
        updateZoomButtons();
    }

    function updateZoomButtons() {
        zoomIn.disabled = cellSize >= maxCellSize;
        zoomOut.disabled = cellSize <= minSize();
        zoomFit.disabled = cellSize === fit();
        zoomStandard.disabled = cellSize === standardCellSize;
    }

    function fitBoard() {
        resizeBoard(fit(), false);
        // Scrollbars can disappear after shrinking the board and free more space.
        const adjustedSize = fit();
        if (adjustedSize !== cellSize) resizeBoard(adjustedSize, false);
        fitted = true;
    }

    function initialize(initialCellSize) {
        const onSmallScreen = window.matchMedia('(max-width: 600px), (pointer: coarse)').matches;
        resizeBoard(onSmallScreen ? Math.max(28, Math.min(standardCellSize, fit())) : Math.min(initialCellSize, maxCellSize), false);
        zoomIn.onclick = () => resizeBoard(Math.min(maxCellSize, roundSize(cellSize * 1.25, Math.ceil)), true);
        zoomOut.onclick = () => resizeBoard(Math.max(minSize(), roundSize(cellSize / 1.25, Math.floor)), true);
        zoomFit.onclick = fitBoard;
        zoomStandard.onclick = () => resizeBoard(standardCellSize, true);
        canvas.onwheel = event => {
            // 横送り・修飾キー付きの操作はブラウザ本来の動作を保つ。
            if (event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY ||
                Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
            event.preventDefault();
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
            const delta = Math.max(-100, Math.min(100, event.deltaY * unit));
            // トラックパッドの細かな移動も蓄積し、整数丸めで失われないようにする。
            const target = Math.max(minSize(), Math.min(maxCellSize, wheelSize * Math.exp(-delta * 0.002)));
            const nextSize = roundSize(target);
            if (nextSize !== cellSize) {
                const rect = viewport.getBoundingClientRect();
                const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
                resizeBoard(nextSize, true, { from: point, to: point });
            }
            wheelSize = target;
        };
    }

    const pinch = {
        size: () => cellSize,
        schedule: callback => requestAnimationFrame(callback),
        apply(size, previous, next) {
            const nextSize = Math.max(minSize(), Math.min(maxCellSize, roundSize(size)));
            if (nextSize === cellSize) {
                viewport.scrollLeft += previous.x - next.x;
                viewport.scrollTop += previous.y - next.y;
                return;
            }
            const rect = viewport.getBoundingClientRect();
            const relative = point => ({ x: point.x - rect.left, y: point.y - rect.top });
            resizeBoard(nextSize, true, { from: relative(previous), to: relative(next) });
        },
    };

    return {
        get cellSize() { return cellSize; },
        refitIfFitted() { if (fitted && cellSize !== fit()) fitBoard(); },
        initialize, fitBoard, updateZoomButtons, clueGutters, pointFor, scrollCellIntoView, centerOnCell, scrollLineIntoView, pinch,
    };
}
