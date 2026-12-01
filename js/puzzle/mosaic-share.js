const normalSharePrefix = '#puzzle=';
const mosaicSharePrefix = '#mosaic=';
const maxPuzzleShareLength = 8_000;
// Allow room for 40,000 cells plus the JSON structure and palette.
const maxSharedPuzzleCells = 40_000;
const maxPuzzleShareBytes = 200_000;
const extraGameSharePrefix = '#game=';
const shareLengthLimit = prefix => prefix === extraGameSharePrefix ? 80_000 : maxPuzzleShareLength;
const shareBytesLimit = prefix => prefix === extraGameSharePrefix ? 900_000 : maxPuzzleShareBytes;

function mosaicShareURL(pageURL, puzzle) {
    return puzzleShareURL(pageURL, puzzle, mosaicSharePrefix);
}

/**
 * 問題だけを共有URLに含める。上限を超える場合は生成しない。
 * @param {string|URL} pageURL
 * @param {PuzzleData} puzzle
 * @param {string} [prefix] - 通常または分割の共有形式
 * @returns {Promise<string|null>}
 */
async function puzzleShareURL(pageURL, { matrix, palette, blank }, prefix = normalSharePrefix) {
    return encodePuzzleShare(pageURL, prefix, { matrix, palette, blank });
}

async function encodePuzzleShare(pageURL, prefix, data) {
    const json = JSON.stringify(data);
    const payload = new Blob([json]);
    if (payload.size > shareBytesLimit(prefix)) return null;
    const stream = payload.stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    if (bytes.length > shareLengthLimit(prefix) * 3 / 4) return null;
    const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const url = new URL(pageURL);
    url.search = '';
    url.hash = prefix + '1.' + encoded;
    return url.href.length <= shareLengthLimit(prefix) ? url.href : null;
}

function readMosaicShare(hash) {
    return readPuzzleShare(hash, mosaicSharePrefix);
}

/**
 * 共有フラグメントを読み、サイズ・形・色番号を検証して問題データを返す。
 * @param {string} hash - # を含むURLのフラグメント
 * @param {string} [prefix] - 期待する共有形式
 * @returns {Promise<PuzzleData>}
 * @throws {Error} 形式が不正、または展開後のサイズが上限を超える場合
 */
async function readPuzzleShare(hash, prefix = normalSharePrefix) {
    const puzzle = await decodePuzzleShare(hash, prefix);
    if (!puzzle || !isValidSharedPuzzle(puzzle, prefix === mosaicSharePrefix)) {
        throw Error('ノノグラムの共有リンクが不正です。');
    }
    const { matrix, palette, blank } = puzzle;
    return { matrix, palette, blank };
}

async function decodePuzzleShare(hash, prefix) {
    const marker = prefix + '1.';
    const invalid = () => new Error('ノノグラムの共有リンクが不正です。');
    if (!hash.startsWith(marker) || hash.length > shareLengthLimit(prefix)) throw invalid();
    const encoded = hash.slice(marker.length);
    if (!/^[A-Za-z0-9_-]+$/.test(encoded)) throw invalid();

    const bytes = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let json = '';
    let size = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > shareBytesLimit(prefix)) throw invalid();
            json += decoder.decode(value, { stream: true });
        }
        json += decoder.decode();
    } catch (error) {
        await reader.cancel().catch(() => {});
        throw error;
    } finally {
        reader.releaseLock();
    }

    return JSON.parse(json);
}

function isValidSharedPuzzle(puzzle, split) {
    return isValidPuzzleData(puzzle, { split, maxColors: 256 });
}

function isValidPuzzleData({ matrix, palette, blank }, { split = false, maxColors = Infinity } = {}) {
    const width = matrix?.[0]?.length;
    if (!Array.isArray(matrix) || !Array.isArray(matrix[0]) || !width ||
        width * matrix.length > maxSharedPuzzleCells || (split && !canSplitPuzzle(matrix))) return false;
    if (!Array.isArray(palette) || !palette.length || palette.length > maxColors ||
        !Number.isInteger(blank) || blank < 0 || blank > palette.length) return false;

    return palette.every(color => Array.isArray(color) && color.length === 3 &&
        color.every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255)) &&
        matrix.every(row => Array.isArray(row) && row.length === width &&
            row.every(color => color === blank || (Number.isInteger(color) && color >= 0 && color < palette.length)));
}
