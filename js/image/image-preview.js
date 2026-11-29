/** キャンバスの表示寸法と描画だけを更新する。 */
function drawPuzzlePreview(canvas, { matrix, palette, blank }) {
    canvas.width = matrix[0].length;
    canvas.height = matrix.length;
    canvas.style.width = Math.min(240, canvas.width * 8, 240 * canvas.width / canvas.height) + 'px';
    const context = canvas.getContext('2d');
    const styles = palette.map(rgb => 'rgb(' + rgb.join(',') + ')');
    matrix.forEach((row, y) => row.forEach((value, x) => {
        context.fillStyle = value === blank ? '#fff' : styles[value];
        context.fillRect(x, y, 1, 1);
    }));
}

// 画像選択から作成プレビュー、共有、プレイ開始までをつなぐ。
function setupImagePicker() {
    const input = document.getElementById('file');
    document.getElementById('open-image').onclick = () => input.click();
    document.getElementById('change-preview-image').onclick = () => input.click();
    const status = document.getElementById('image-status');
    const preview = document.getElementById('image-preview');
    const cropButton = document.getElementById('open-image-crop');
    const openCrop = setupImageCrop();
    const resetPreviewTabs = setupTabs(preview);
    const canvas = document.getElementById('preview-canvas');
    const side = document.getElementById('puzzle-side');
    const sideRange = document.getElementById('puzzle-side-range');
    const sideEstimate = document.getElementById('puzzle-side-estimate');
    const resetSize = document.getElementById('reset-puzzle-side');
    const mode = document.getElementById('puzzle-mode');
    const threshold = document.getElementById('threshold');
    const colorCount = document.getElementById('paint-color-count');
    const colorPanel = document.getElementById('paint-color-count-panel');
    const colorLimit = document.getElementById('paint-color-limit');
    const colorResult = document.getElementById('paint-color-result');
    const playPreview = document.getElementById('play-preview');
    const launchGame = document.getElementById('launch-image-game');
    const paintPreview = document.getElementById('paint-preview');
    const sharePaintPreview = document.getElementById('share-paint-preview');
    const paintHelp = document.getElementById('preview-paint-help');
    const splitPreview = document.getElementById('split-preview');
    const playOptions = document.getElementById('preview-play-options');
    const splitHelp = document.getElementById('preview-split-help');
    let currentImage;
    const previewQuality = document.getElementById('preview-quality');
    const previewLogic = document.getElementById('preview-logic');
    let previewLogicResult;
    function readPreviewClues() {
        const { matrix, blank } = currentImage.puzzle;
        const { rows: [rows], columns: [columns] } = makePuzzleClues(matrix, blank);
        return { rows, columns, blank };
    }
    const resetPreviewQuality = setupQualityCheck(previewQuality,
        document.getElementById('preview-quality-result'), readPreviewClues);
    const resetPreviewLogic = setupQualityCheck(previewLogic,
        document.getElementById('preview-logic-result'),
        () => ({ ...readPreviewClues(), check: 'logic', answer: currentImage.puzzle.matrix }),
        result => {
            previewLogicResult = result?.preparation ? result : undefined;
            const fixed = result?.preparation?.fixedSlashes.length;
            return lineSolvabilityMessage(result) + (fixed ? ' 最初からある青い斜線を含めて調べました。' : '');
        }, '行・列の推理で解けるか調べています…');

    function resetPreviewChecks() {
        resetPreviewQuality();
        resetPreviewLogic();
        previewQuality.disabled = playPreview.disabled;
        previewLogic.disabled = playPreview.disabled;
        previewLogicResult = undefined;
    }

    function usesIndexedColors() {
        return mode.value === 'color' && Boolean(currentImage.originalPuzzle);
    }

    function originalShareSource() {
        return currentImage.puzzle === currentImage.originalPuzzle ? currentImage.shareSource : undefined;
    }

    function updateColorLimit(indexed) {
        const originalColors = indexed && colorCount.value === colorCount.max;
        colorLimit.value = originalColors ? '元の配色' : colorCount.value + '色';
        colorCount.setAttribute('aria-valuetext', colorLimit.value);
    }

    function updatePreview() {
        const useColor = mode.value === 'color';
        const indexed = usesIndexedColors();
        resetPreviewChecks();
        let puzzle;
        if (indexed) {
            puzzle = currentImage.indexedPuzzle;
            if (colorCount.value !== colorCount.max) {
                puzzle = reduceIndexedPuzzle(puzzle, colorCount.valueAsNumber);
            }
        } else if (useColor) {
            currentImage.colorPuzzle ??= makeColorPuzzle(currentImage.imageData, colorCount.valueAsNumber);
            puzzle = currentImage.colorPuzzle;
        } else {
            puzzle = {
                matrix: makeMonochromeMatrix(currentImage.imageData, Number(threshold.value)),
                palette: [[255, 255, 255], [0, 0, 0]],
                blank: 0,
            };
        }
        currentImage.puzzle = puzzle;
        launchGame.disabled = playPreview.disabled;
        const paintProblem = paintPuzzleProblem(puzzle);
        paintPreview.disabled = sharePaintPreview.disabled = playPreview.disabled || Boolean(paintProblem);
        paintHelp.textContent = paintProblem || '番号と同じ色でマスを塗って、絵を完成させます。';
        const { matrix } = puzzle;
        const { naturalWidth, naturalHeight } = currentImage.image;
        const crop = currentImage.crop;
        document.getElementById('preview-size').textContent =
            '元画像 ' + naturalWidth + ' × ' + naturalHeight +
            (crop ? ' ／ 切り抜き ' + crop.width + ' × ' + crop.height : '') +
            ' ／ 盤面 ' + matrix[0].length + ' × ' + matrix.length + ' マス';
        document.getElementById('preview-original-color').hidden = !indexed;
        resetSize.disabled = side.value === side.max;
        resetSize.hidden = !indexed;
        const tileCount = mosaicTileCount(matrix);
        const withinLimit = tileCount <= MAX_MOSAIC_TILES;
        splitPreview.disabled = playPreview.disabled || !withinLimit;
        const preferSplit = withinLimit && tileCount > 1;
        const primary = preferSplit ? splitPreview : playPreview;
        splitPreview.className = preferSplit ? 'action-link action-primary' : 'action-link';
        playPreview.className = preferSplit ? 'action-link' : 'action-link action-primary';
        if (playOptions.firstElementChild !== primary) playOptions.prepend(primary);
        if (!withinLimit) {
            splitHelp.textContent = 'この画像は' + tileCount + '区画になります。分割は' + MAX_MOSAIC_TILES +
                '区画までです。「色とマス数」でマス数を減らしてください。';
        } else {
            splitHelp.textContent = tileCount === 1
                ? '10×10に収まる画像は、分けて遊ぶと1区画になります。'
                : '10×10の小さな区画を解いて、1枚の絵を完成させます。';
        }
        if (!playPreview.disabled) {
            updatePuzzleSharing(puzzle, originalShareSource());
        }
        document.getElementById('threshold-panel').hidden = useColor;
        colorPanel.hidden = !useColor;
        if (!colorPanel.hidden) {
            const usedColors = new Set();
            for (const row of matrix) {
                for (const color of row) usedColors.add(color);
            }
            usedColors.delete(puzzle.blank);
            updateColorLimit(indexed);
            colorResult.textContent = '変換結果：塗る色' + usedColors.size + '色 ＋ 背景色1色。';
        }
        document.getElementById('threshold-value').value = threshold.value;
        drawPuzzlePreview(canvas, puzzle);

        const first = matrix[0][0];
        const uniform = matrix.every(row => row.every(value => value === first));
        let message = '';
        if (uniform) {
            message = useColor
                ? '盤面が一色になっています。別の画像やマス数をお試しください。'
                : '白か黒の一色になっています。境目を調整するか、明暗の差がある画像をお試しください。';
        }
        document.getElementById('preview-message').textContent = message;
    }

    function resetThreshold() {
        threshold.value = String(currentImage.suggestedThreshold);
        updatePreview();
    }

    function updateSize() {
        playPreview.disabled = false;
        sideRange.value = side.value;
        if (usesIndexedColors()) {
            currentImage.indexedPuzzle = resizeIndexedPuzzle(currentImage.originalPuzzle, side.valueAsNumber);
            updatePreview();
            return;
        }
        const image = currentImage.croppedImage ?? currentImage.image;
        const imageData = rasterizePuzzleImage(image, side.valueAsNumber,
            side.valueAsNumber === currentImage.pixelArtSide);
        currentImage.imageData = imageData;
        currentImage.colorPuzzle = undefined;
        currentImage.suggestedThreshold = suggestMonochromeThreshold(imageData);
        resetThreshold();
    }

    function updateSizeLimit(reset) {
        const { width, height } = currentImage.crop ?? fullImageRegion(currentImage.image);
        const originalSide = Math.max(width, height);
        const indexed = usesIndexedColors();
        const limit = indexed ? originalSide : Math.min(originalSide, MAX_PUZZLE_SIDE);
        side.max = String(limit);
        sideRange.max = side.max;
        if (reset || !side.validity.valid || !side.value) {
            const convertedSide = currentImage.pixelArtSide ?? (originalSide > MAX_PUZZLE_SIDE ? SUGGESTED_PHOTO_SIDE : originalSide);
            side.value = String(indexed ? originalSide : convertedSide);
        }
    }

    function updateSourceSize() {
        const { width, height } = currentImage.crop ?? fullImageRegion(currentImage.image);
        const originalSide = Math.max(width, height);
        updateSizeLimit(true);
        updateSize();
        const estimatedSide = currentImage.pixelArtSide;
        sideEstimate.hidden = !estimatedSide;
        sideEstimate.textContent = estimatedSide
            ? 'ドット絵の格子から、長い辺を' + estimatedSide + 'マスと推定しました。'
            : '';
        status.textContent = !estimatedSide && !usesIndexedColors() && originalSide > MAX_PUZZLE_SIDE
            ? '大きな画像なので、最長辺' + SUGGESTED_PHOTO_SIDE + 'マスを提案します。' +
              MAX_PUZZLE_SIDE + 'マスまで変更できます。'
            : '';
    }

    function openPreview() {
        cropButton.hidden = !currentImage.canCrop;
        const hasColorMode = Boolean(currentImage.originalPuzzle) || currentImage.canMakeConvertedColor;
        document.getElementById('puzzle-mode-panel').hidden = !hasColorMode;
        mode.value = hasColorMode ? 'color' : 'monochrome';
        // 右端は元の配色。元の色数が16色を超えていても復元できる。
        colorCount.max = String(currentImage.originalPuzzle ? MAX_CONVERSION_COLORS + 1 : MAX_CONVERSION_COLORS);
        colorCount.value = colorCount.max;
        updateSourceSize();
        resetPreviewTabs();
        preview.hidden = false;
        leavePuzzleScreen();
        document.getElementById('preview-heading').focus();
    }

    cropButton.addEventListener('click', () => {
        const selection = currentImage;
        openCrop(selection.image, selection.crop, (crop, croppedImage) => {
            if (selection !== currentImage) {
                croppedImage?.close();
                return;
            }
            selection.croppedImage?.close();
            selection.crop = crop;
            selection.croppedImage = croppedImage;
            selection.pixelArtSide = suggestPixelArtSide(croppedImage ?? selection.image);
            updateSourceSize();
        });
    });

    input.addEventListener('change', async () => {
        const file = input.files[0];
        if (!file) return;
        document.getElementById('shared-link-status').textContent = '';
        const selection = {};
        currentImage?.croppedImage?.close();
        currentImage = selection;
        updatePuzzleSharing();
        resetPreviewChecks();
        preview.hidden = true;
        status.textContent = '画像を読み込んでいます…';
        try {
            const decoded = await readPuzzleImage(file);
            if (currentImage !== selection) return;
            selection.image = decoded.image;
            selection.canMakeConvertedColor = decoded.canMakeConvertedColor;
            selection.canCrop = decoded.canCrop;
            let fallbackMessage;
            if (decoded.canPlayLegacyColor) {
                try {
                    const src = await readBase64(file);
                    if (currentImage !== selection) return;
                    selection.originalPuzzle = decodeLegacyPng(src);
                    selection.shareSource = src;
                } catch {
                    if (currentImage !== selection) return;
                    fallbackMessage = 'このPNGはカラー問題にできません。白黒のプレビューを表示しました。';
                }
            }
            if (!selection.originalPuzzle) selection.pixelArtSide = suggestPixelArtSide(decoded.image);
            openPreview();
            if (fallbackMessage) status.textContent = fallbackMessage;
        } catch (error) {
            if (currentImage !== selection) return;
            currentImage = undefined;
            input.value = '';
            status.textContent = error.message;
        }
    });

    side.addEventListener('input', () => {
        playPreview.disabled = !side.validity.valid || !side.value;
        splitPreview.disabled = playPreview.disabled;
        launchGame.disabled = playPreview.disabled;
        paintPreview.disabled = sharePaintPreview.disabled = playPreview.disabled;
        if (playPreview.disabled) {
            resetSize.disabled = false;
            resetPreviewChecks();
            updatePuzzleSharing();
        } else {
            updateSize();
        }
    });
    sideRange.addEventListener('input', () => {
        side.value = sideRange.value;
        updateSize();
    });
    mode.addEventListener('change', () => {
        if (currentImage.originalPuzzle) {
            status.textContent = '';
            updateSizeLimit(false);
            updateSize();
        } else updatePreview();
    });
    resetSize.addEventListener('click', () => {
        side.value = side.max;
        updateSize();
        side.focus();
    });
    threshold.addEventListener('input', () => {
        if (!playPreview.disabled) updatePreview();
    });
    colorCount.addEventListener('input', () => {
        currentImage.colorPuzzle = undefined;
        if (playPreview.disabled) updateColorLimit(usesIndexedColors());
        else updatePreview();
    });
    document.getElementById('reset-threshold').addEventListener('click', () => {
        if (!playPreview.disabled) resetThreshold();
    });
    playPreview.addEventListener('click', () => {
        const initialCheck = previewLogicResult;
        resetPreviewChecks();
        const generated = !usesIndexedColors();
        const shareSource = originalShareSource();
        startPuzzle(currentImage.puzzle, { generated, initialCheck, shareSource, fitOnStart: true });
    });
    launchGame.addEventListener('click', async () => {
        if (!currentImage?.puzzle || playPreview.disabled) return;
        const id = document.getElementById('preview-image-game').value;
        const target = new URL('image-games.html', location.href);
        target.searchParams.set('game', id);
        try {
            const record = { version: 1, problem: currentImage.puzzle };
            try {
                sessionStorage.setItem('nonogram:game:' + id + ':v1:draft', JSON.stringify(record));
                target.searchParams.set('start', 'draft');
                location.assign(target.href);
            } catch {
                const link = await encodePuzzleShare(target, '#game=', { ...record, id });
                if (!link) throw Error();
                location.assign(link);
            }
        } catch {
            document.getElementById('image-game-launch-status').textContent =
                '問題を開けませんでした。色やマス数を減らしてお試しください。';
        }
    });
    paintPreview.addEventListener('click', () => startPaintPuzzle(currentImage.puzzle));
    sharePaintPreview.addEventListener('click', () => openPaintShare(normalizePaintPuzzle(currentImage.puzzle)));
    splitPreview.addEventListener('click', () => {
        resetPreviewChecks();
        openMosaic(currentImage.puzzle);
    });
}
