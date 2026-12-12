// 塗り絵のルール。画像処理・画面・ノノグラムの判定から独立させる。
const paintSharePrefix = '#paint=';

function usedPaletteIndices(matrix) {
    const used = new Set();
    matrix.forEach(row => row.forEach(index => used.add(index)));
    return used;
}

function inspectPaintPuzzle(puzzle) {
    // 共有形式の総マス数制限より先に、プレビューで調整できる寸法を案内する。
    const matrix = puzzle?.matrix;
    if (Array.isArray(matrix) && Array.isArray(matrix[0]) && (matrix.length > 200 || matrix[0].length > 200)) {
        return { problem: '塗り絵は最長辺200マスまでです。「色とマス数」でマス数を減らしてください。' };
    }
    if (!puzzle || !isValidSharedPuzzle(puzzle, false)) return { problem: '画像のデータを読み直してください。' };
    // 番号が多いときだけ、白い背景と同じ色や重複したRGBをまとめて数える。
    const used = usedPaletteIndices(puzzle.matrix);
    if (used.size > 16) {
        const colors = new Set(Array.from(used, color => paintColorRGB(puzzle, color).join(',')));
        if (colors.size > 16) {
            return { problem: '塗り絵は背景込み16色までです。「色とマス数」で色数を減らしてください。' };
        }
    }
    return { problem: '', used };
}

function paintPuzzleProblem(puzzle) {
    return inspectPaintPuzzle(puzzle).problem;
}

function paintColorRGB(puzzle, color) {
    return color === puzzle.blank ? [255, 255, 255] : puzzle.palette[color];
}

/** 0は未着色用。盤面にある色（白い背景を含む）には1から番号を振る。 */
function normalizePaintPuzzle(puzzle) {
    const { problem, used } = inspectPaintPuzzle(puzzle);
    if (problem) throw new Error(problem);
    const { matrix, blank } = puzzle;
    const colors = [...used].filter(color => color !== blank).sort((a, b) => a - b);
    if (used.has(blank)) colors.push(blank);

    const palette = [[255, 255, 255]];
    const indices = new Map();
    const byRGB = new Map();
    for (const color of colors) {
        const rgb = paintColorRGB(puzzle, color);
        const key = rgb.join(',');
        if (!byRGB.has(key)) {
            byRGB.set(key, palette.length);
            palette.push(rgb.slice());
        }
        indices.set(color, byRGB.get(key));
    }
    return { matrix: matrix.map(row => row.map(color => indices.get(color))), palette, blank: 0 };
}

/** 使用する色だけを残し、空白を0に揃える。 */
function normalizePuzzlePalette(puzzle) {
    const colors = [...usedPaletteIndices(puzzle.matrix)].filter(color => color !== puzzle.blank).sort((a, b) => a - b);
    const indices = new Map(colors.map((color, index) => [color, index + 1]));
    return {
        matrix: puzzle.matrix.map(row => row.map(color => color === puzzle.blank ? 0 : indices.get(color))),
        palette: [[255, 255, 255], ...colors.map(color => puzzle.palette[color].slice())],
        blank: 0,
    };
}

function canPaintNumberCell(answer, cells, blank, { row, column }, color) {
    return color !== blank && answer[row]?.[column] === color && cells[row]?.[column] === blank;
}

function paintColorProgress({ matrix, palette, blank }, cells) {
    const remaining = Array(palette.length).fill(0);
    for (let row = 0; row < matrix.length; row++) {
        for (let column = 0; column < matrix[row].length; column++) {
            const color = matrix[row][column];
            if (color !== blank && cells[row][column] !== color) remaining[color]++;
        }
    }
    return remaining;
}

function nextPaintColor(remaining, current) {
    for (let step = 1; step <= remaining.length; step++) {
        const color = (current + step) % remaining.length;
        if (remaining[color] > 0) return color;
    }
    return null;
}

/** 直接押したマスを優先し、空白などの境界付近だけ一意の対象を補う。 */
function paintTouchCell(point, columns, rows, tolerance, canPaint) {
    const direct = boardCellAt(point, columns, rows);
    if (!point || (direct && canPaint(direct))) return direct;
    // 呼び出し側で別の色・塗り済みマスへの補正を抑え、空白の境界だけを補う。
    const candidates = [];
    for (let row = Math.max(0, Math.floor(point.y - tolerance)); row <= Math.min(rows - 1, Math.floor(point.y + tolerance)); row++) {
        for (let column = Math.max(0, Math.floor(point.x - tolerance)); column <= Math.min(columns - 1, Math.floor(point.x + tolerance)); column++) {
            const cell = { row, column };
            if (canPaint(cell)) candidates.push(cell);
        }
    }
    return candidates.length === 1 ? candidates[0] : direct;
}

function paintSamplePuzzle() {
    const lines = ['..........', '......55..', '...1..55..', '..111.....', '.11111....', '..222..4..', '..232.444.', '..222..4..', '.44444444.', '..........'];
    return {
        matrix: lines.map(line => [...line].map(value => value === '.' ? 0 : Number(value))),
        palette: [[255, 255, 255], [214, 69, 69], [168, 107, 69], [77, 143, 232], [82, 166, 107], [245, 211, 77]],
        blank: 0,
    };
}

async function readPaintShare(hash) {
    return normalizePaintPuzzle(await readPuzzleShare(hash, paintSharePrefix));
}
