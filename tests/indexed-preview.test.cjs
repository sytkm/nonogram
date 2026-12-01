const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

function setup({ decodeFails = false, pngColorType, pixelArtSide, indexedPuzzle } = {}) {
    const elements = {};
    const painted = [];
    const starts = [];
    const mosaics = [];
    const splitShares = [];
    const normalShares = [];
    const sourceReads = [];
    let rasterizations = 0;
    const ctx = { fillRect() { painted.push(this.fillStyle); } };
    function element(id) {
        return elements[id] ??= {
            hidden: false, disabled: false, value: '', textContent: '', style: {},
            validity: { valid: true }, files: [{}],
            get valueAsNumber() { return Number(this.value); },
            addEventListener(type, handler) { this[type] = handler; },
            prepend(child) { this.firstElementChild = child; },
            setAttribute(name, value) { this[name] = value; },
            focus() {}, getContext: () => ctx,
        };
    }
    const original = indexedPuzzle ?? {
        matrix: [Array(201).fill(0), Array(201).fill(2)],
        palette: [[200, 20, 30], [10, 40, 220]], blank: 2,
    };
    const context = vm.createContext({
        window: { location: { href: 'https://example.com/nonogram/' } }, document: { getElementById: element },
        setupTabs: () => () => {},
        setupImageCrop: () => () => {},
        isValidSharedPuzzle: () => true,
        maxSharedPuzzleCells: 40_000,
        puzzleShareURL: (_, puzzle) => new Promise(resolve => normalShares.push({ puzzle, resolve })),
        mosaicShareURL: (_, puzzle) => new Promise(resolve => splitShares.push({ puzzle, resolve })),
        setupQualityCheck: () => () => {},
    });
    for (const name of ['js/image/image-input.js', 'js/play/mosaic.js', 'js/ui/share-controls.js', 'js/puzzle/paint-by-number.js', 'js/puzzle/puzzle-rules.js', 'js/image/image-preview.js']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), context);
    }
    context.setupPuzzleShare = (group, url) => { group.url = url; };
    context.legacyPuzzleShareURL = (_, source) => '?' + source;
    if (pngColorType === undefined) {
        context.readPuzzleImage = async () => ({
            image: { naturalWidth: 201, naturalHeight: 2 }, canPlayLegacyColor: true,
        });
    } else {
        const header = new Uint8Array(29);
        header.set([137, 80, 78, 71, 13, 10, 26, 10]);
        header[25] = pngColorType;
        element('file').files = [{ slice: () => ({ arrayBuffer: async () => header.buffer }) }];
        context.URL = { createObjectURL: () => 'blob:image', revokeObjectURL() {} };
        context.Image = class {
            naturalWidth = pixelArtSide ? 8 : 2;
            naturalHeight = pixelArtSide ? 8 : 2;
            async decode() {}
        };
    }
    context.readBase64 = async () => 'original-png';
    context.decodeLegacyPng = () => {
        if (decodeFails) throw new Error('unsupported');
        return original;
    };
    context.suggestPixelArtSide = () => pixelArtSide;
    context.rasterizePuzzleImage = (_, longestSide, preservePixels) => {
        rasterizations++;
        sourceReads.push({ longestSide, preservePixels });
        if (longestSide === 1) return { width: 1, height: 1, data: [230, 20, 40, 255] };
        if (pngColorType !== undefined) {
            return { width: 2, height: 2, data: [230, 20, 40, 255, 12, 45, 235, 255, 0, 0, 0, 0, 255, 255, 255, 255] };
        }
        return { width: 2, height: 1, data: [0, 0, 0, 255, 255, 255, 255, 255] };
    };
    context.leavePuzzleScreen = () => {};
    context.startPuzzle = (puzzle, options) => starts.push({ puzzle, options });
    context.openMosaic = puzzle => mosaics.push(puzzle);
    context.setupImagePicker();
    return { element, original, painted, starts, mosaics, splitShares, normalShares, sourceReads,
        makeNumber: context.makeNumber, rasterizations: () => rasterizations };
}

test('パレットPNGは200マス超でも再変換せずプレビューし、空白を白で描く', async () => {
    const ui = setup();
    await ui.element('file').change();
    assert.equal(ui.starts.length, 0);
    assert.equal(ui.rasterizations(), 0);
    assert.equal(ui.element('image-preview').hidden, false);
    assert.equal(ui.element('puzzle-size-panel').hidden, false);
    assert.equal(ui.element('threshold-panel').hidden, true);
    assert.equal(ui.element('paint-color-count-panel').hidden, false);
    assert.equal(ui.element('paint-color-limit').value, '元の配色');
    assert.equal(ui.element('puzzle-side-range').hidden, false);
    assert.equal(ui.element('puzzle-side-estimate').hidden, true);
    assert.equal(ui.element('image-status').textContent, '');
    assert.equal(ui.element('puzzle-side').value, '201');
    assert.equal(ui.element('reset-puzzle-side').disabled, true);
    assert.equal(ui.element('preview-canvas').width, 201);
    assert.equal(ui.element('preview-canvas').height, 2);
    assert.match(ui.element('preview-size').textContent, /盤面 201 × 2/);
    assert.equal(ui.painted[0], 'rgb(200,20,30)');
    assert.equal(ui.painted.at(-1), '#fff');
});

test('元のPNGの共有操作はプレビューにあり、元のマス・色・空白で遊べる', async () => {
    const ui = setup();
    await ui.element('file').change();
    ui.element('play-preview').click();
    assert.equal(ui.starts[0].puzzle, ui.original);
    assert.equal(ui.element('preview-share').url, '?original-png');
    assert.equal(ui.starts[0].options.generated, false);
});

test('読み込んだパレットPNGの同じ塗り色を統合し、空白と異なる色は区別する', async () => {
    const ui = setup({
        indexedPuzzle: {
            // 0番と3番は同じRGBでも、0番は空白、3番は塗り色。
            matrix: [[2, 1, 0, 3, 4]],
            palette: [[255, 255, 255], [0, 20, 55], [0, 20, 55], [255, 255, 255], [0, 20, 56]],
            blank: 0,
        },
    });
    await ui.element('file').change();
    assert.match(ui.element('paint-color-result').textContent, /塗る色3色 ＋ 背景色1色/);
    ui.element('split-preview').click();
    ui.element('play-preview').click();
    const { matrix, blank } = ui.mosaics[0];
    assert.deepEqual([...matrix[0]], [1, 1, 0, 3, 4]);
    assert.equal(blank, 0);
    assert.equal(JSON.stringify(ui.makeNumber(matrix, blank)[0]), '[[[1,2],[3,1],[4,1]]]');
    assert.deepEqual(ui.original.matrix, [[2, 1, 0, 3, 4]]);
    assert.equal(ui.normalShares[0].puzzle, ui.mosaics[0]);
    assert.equal(ui.splitShares[0].puzzle, ui.mosaics[0]);
    assert.equal(ui.starts[0].puzzle, ui.mosaics[0]);
    assert.equal(ui.starts[0].options.shareSource, undefined);
});

test('白黒を調整した後、不正なサイズからでも元のカラーへ戻れる', async () => {
    const ui = setup();
    await ui.element('file').change();
    ui.element('puzzle-mode').value = 'monochrome';
    ui.element('puzzle-mode').change();
    assert.equal(ui.rasterizations(), 1);
    assert.equal(ui.element('puzzle-size-panel').hidden, false);
    assert.equal(ui.element('threshold-panel').hidden, false);
    ui.element('puzzle-side').validity.valid = false;
    ui.element('puzzle-side').value = '';
    ui.element('puzzle-side').input();
    assert.equal(ui.element('play-preview').disabled, true);
    ui.element('puzzle-mode').value = 'color';
    ui.element('puzzle-mode').change();
    assert.equal(ui.element('puzzle-size-panel').hidden, false);
    assert.equal(ui.element('play-preview').disabled, false);
    assert.equal(ui.element('preview-quality').disabled, false);
    ui.element('play-preview').click();
    assert.equal(ui.starts[0].puzzle, ui.original);
});

test('カラーPNGの読み込みが失敗した場合は従来の白黒プレビューに戻す', async () => {
    const ui = setup({ decodeFails: true });
    await ui.element('file').change();
    assert.equal(ui.starts.length, 0);
    assert.equal(ui.element('puzzle-size-panel').hidden, false);
    assert.equal(ui.element('threshold-panel').hidden, false);
    assert.equal(ui.element('puzzle-mode-panel').hidden, true);
    assert.match(ui.element('image-status').textContent, /白黒のプレビュー/);
});

test('白黒に切り替えると古い共有リンクを消し、新しい通常リンクを作る', async () => {
    const ui = setup();
    await ui.element('file').change();
    assert.equal(ui.splitShares[0].puzzle, ui.original);
    ui.element('puzzle-mode').value = 'monochrome';
    ui.element('puzzle-mode').change();
    ui.splitShares[0].resolve('#old-split');
    await new Promise(setImmediate);
    assert.equal(ui.element('preview-share').url, null);
    assert.equal(ui.element('preview-mosaic-share').url, null);
    const singleTile = ui.splitShares.at(-1);
    singleTile.resolve('#mosaic=1.single');
    ui.normalShares[0].resolve('#puzzle=1.monochrome');
    await new Promise(setImmediate);
    assert.equal(ui.element('preview-share').url, '#puzzle=1.monochrome');
    assert.equal(ui.element('preview-mosaic-share').url, '#mosaic=1.single');
    assert.equal(ui.element('preview-play-options').firstElementChild, ui.element('play-preview'));
    assert.equal(ui.element('split-preview').disabled, false);
    ui.element('puzzle-mode').value = 'color';
    ui.element('puzzle-mode').change();
    assert.equal(ui.element('preview-share').url, '?original-png');
    assert.equal(ui.element('preview-play-options').firstElementChild, ui.element('split-preview'));
});

test('RGB・RGBAのPNGは通常のカラー変換で遊べる', async () => {
    for (const pngColorType of [2, 6]) {
        const ui = setup({ pngColorType });
        await ui.element('file').change();
        assert.equal(ui.element('puzzle-mode-panel').hidden, false);
        assert.equal(ui.element('puzzle-mode').value, 'color');
        ui.normalShares[0].resolve('#puzzle=1.color');
        await new Promise(setImmediate);
        assert.equal(ui.element('preview-share').url, '#puzzle=1.color');
        assert.equal(ui.element('preview-mosaic-share').url, null);
        ui.element('play-preview').click();
        const { matrix, palette, blank } = ui.starts[0].puzzle;
        assert.notEqual(matrix[0][0], matrix[0][1]);
        assert.deepEqual([...palette[matrix[0][0]]], [230, 20, 40]);
        assert.deepEqual([...palette[matrix[0][1]]], [12, 45, 235]);
        assert.equal(matrix[1][0], blank);
    }
});

test('画像変換の色数・マス数を調整すると、共有とプレイにプレビューの盤面を渡す', async () => {
    const ui = setup({ pngColorType: 6 });
    await ui.element('file').change();
    assert.equal(ui.element('puzzle-side-range').hidden, false);
    assert.equal(ui.element('puzzle-side-range').value, '2');
    assert.equal(ui.element('paint-color-count-panel').hidden, false);
    assert.equal(ui.element('paint-color-limit').value, '16色');
    assert.match(ui.element('paint-color-result').textContent, /塗る色2色 ＋ 背景色1色/);

    ui.element('paint-color-count').value = '2';
    ui.element('paint-color-count').input();
    assert.equal(ui.rasterizations(), 1);
    assert.match(ui.element('paint-color-result').textContent, /塗る色1色 ＋ 背景色1色/);
    const puzzle = ui.normalShares.at(-1).puzzle;
    assert.equal(puzzle.palette.length, 2);
    assert.equal(puzzle.matrix[1][0], puzzle.blank);
    ui.element('play-preview').click();
    assert.equal(ui.starts.at(-1).puzzle, puzzle);

    ui.element('puzzle-side-range').value = '1';
    ui.element('puzzle-side-range').input();
    assert.equal(ui.element('puzzle-side').value, '1');
    assert.equal(ui.normalShares.at(-1).puzzle.matrix[0].length, 1);
    ui.element('puzzle-mode').value = 'monochrome';
    ui.element('puzzle-mode').change();
    assert.equal(ui.element('paint-color-count-panel').hidden, true);
    assert.equal(ui.element('threshold-panel').hidden, false);
    ui.element('puzzle-mode').value = 'color';
    ui.element('puzzle-mode').change();
    assert.equal(ui.element('paint-color-limit').value, '2色');
});

test('推定した長辺を初期値にし、そのマス数で変換するときだけ色を混ぜない', async () => {
    const ui = setup({ pngColorType: 6, pixelArtSide: 2 });
    await ui.element('file').change();
    assert.equal(ui.element('puzzle-side').value, '2');
    assert.deepEqual(ui.sourceReads[0], { longestSide: 2, preservePixels: true });
    assert.equal(ui.element('puzzle-side-estimate').hidden, false);
    assert.match(ui.element('puzzle-side-estimate').textContent, /長い辺を2マスと推定/);
    assert.equal(ui.element('image-status').textContent, '');
    ui.element('puzzle-side-range').value = '1';
    ui.element('puzzle-side-range').input();
    assert.deepEqual(ui.sourceReads.at(-1), { longestSide: 1, preservePixels: false });
    ui.element('puzzle-side-range').value = '2';
    ui.element('puzzle-side-range').input();
    assert.deepEqual(ui.sourceReads.at(-1), { longestSide: 2, preservePixels: true });
});

test('カラーの縮小は元の色と空白を使い、通常共有には縮小後の盤面を渡す', async () => {
    const ui = setup();
    await ui.element('file').change();
    ui.element('puzzle-side').value = '110';
    ui.element('puzzle-side').input();
    assert.equal(ui.rasterizations(), 0);
    assert.equal(ui.element('preview-canvas').width, 110);
    const resized = ui.normalShares.at(-1).puzzle;
    assert.equal(resized.palette, ui.original.palette);
    assert.equal(resized.blank, ui.original.blank);
    ui.element('play-preview').click();
    assert.equal(ui.starts.at(-1).puzzle, resized);
    assert.equal(ui.starts.at(-1).options.generated, false);
    assert.equal(ui.starts.at(-1).options.shareSource, undefined);

    ui.element('reset-puzzle-side').click();
    assert.equal(ui.element('puzzle-side').value, '201');
    assert.equal(ui.element('preview-share').url, '?original-png');
    ui.element('play-preview').click();
    assert.equal(ui.starts.at(-1).puzzle, ui.original);
});

test('パレットPNGの減色は塗るマスと空白を保ち、マス数と配色は別々に元へ戻せる', async () => {
    const ui = setup({ indexedPuzzle: {
        matrix: Array.from({ length: 2 }, () => Array.from({ length: 201 }, (_, i) => i % 4)),
        palette: [[200, 20, 30], [10, 40, 220], [253, 252, 251]],
        blank: 3,
    } });
    await ui.element('file').change();
    const slider = ui.element('paint-color-count');
    slider.value = '2';
    slider.input();
    const reduced = ui.normalShares.at(-1).puzzle;
    assert.equal(ui.splitShares.at(-1).puzzle, reduced);
    assert.equal(reduced.palette.length, 2);
    assert.deepEqual([...reduced.matrix[0].slice(0, 4)], [1, 1, 1, 0]);
    assert.equal(ui.element('reset-puzzle-side').disabled, true);
    assert.equal(ui.element('preview-share').url, null);
    ui.element('play-preview').click();
    assert.equal(ui.starts.at(-1).puzzle, reduced);
    assert.equal(ui.starts.at(-1).options.shareSource, undefined);

    const size = ui.element('puzzle-side-range');
    size.value = '110';
    size.input();
    assert.equal(ui.normalShares.at(-1).puzzle.matrix[0].length, 110);
    ui.element('reset-puzzle-side').click();
    assert.equal(size.value, '201');
    assert.equal(slider.value, '2');
    assert.equal(ui.normalShares.at(-1).puzzle.palette.length, 2);

    slider.value = slider.max;
    slider.input();
    assert.equal(ui.element('preview-share').url, '?original-png');
    ui.element('play-preview').click();
    assert.equal(ui.starts.at(-1).puzzle, ui.original);
    assert.equal(ui.rasterizations(), 0);
});

test('塗り絵の寸法上限は既存ノノグラムを制限せず、調整後だけ塗り絵を開始できる', async () => {
    const ui = setup();
    await ui.element('file').change();
    assert.equal(ui.element('play-preview').disabled, false);
    assert.equal(ui.element('paint-preview').disabled, true);
    assert.match(ui.element('preview-paint-help').textContent, /200マス/);
    ui.element('puzzle-side').value = '200';
    ui.element('puzzle-side').input();
    assert.equal(ui.element('paint-preview').disabled, false);
});

test('塗り色16色のパレットPNGは元の配色を保ち、減色すれば塗り絵を開始できる', async () => {
    const ui = setup({ indexedPuzzle: {
        matrix: [Array.from({ length: 17 }, (_, n) => n)],
        palette: Array.from({ length: 16 }, (_, n) => [n * 15, n * 10, n * 5]), blank: 16,
    } });
    await ui.element('file').change();
    assert.equal(ui.element('play-preview').disabled, false);
    assert.equal(ui.element('paint-preview').disabled, true);
    assert.match(ui.element('preview-paint-help').textContent, /16色/);
    ui.element('paint-color-count').value = '16';
    ui.element('paint-color-count').input();
    assert.equal(ui.element('paint-preview').disabled, false);
});
