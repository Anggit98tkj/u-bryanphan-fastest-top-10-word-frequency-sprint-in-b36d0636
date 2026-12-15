import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

// The only file in /input is <id>.in; the answer goes to /output/<id>.out.
const files = readdirSync('/input');
let name = '';
for (let i = 0; i < files.length; i++) {
  if (files[i].endsWith('.in')) { name = files[i]; break; }
}
const buf = readFileSync('/input/' + name);
const n = buf.length;

// Two counting paths, chosen by the average word length in the first
// 32 KiB. Ordinary text has short words and goes through a hash table
// over the raw bytes, allocating no string per word. Text made of very
// long words is faster through the engine's own split and Map, whose
// hashing and comparing run in native code. Both paths count exactly
// and break ties by ascending word order.
let sampleWords = 0;
let sampleLetters = 0;
let inWord = false;
const sampleEnd = n < 32768 ? n : 32768;
for (let i = 0; i < sampleEnd; i++) {
  const c = buf[i];
  if (c >= 97 && c <= 122) {
    sampleLetters++;
    if (!inWord) { sampleWords++; inWord = true; }
  } else {
    inWord = false;
  }
}

let out = '';
if (sampleWords > 0 && sampleLetters > sampleWords * 14) {
  out = countLongWords();
} else {
  out = countShortWords();
}
writeFileSync('/output/' + name.slice(0, -3) + '.out', out);

function countLongWords(): string {
  const map = new Map<string, number>();
  const words = buf.toString('latin1').split(/[^a-z]+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w) map.set(w, (map.get(w) || 0) + 1);
  }
  const topWord: string[] = [];
  const topCount: number[] = [];
  for (const [w, count] of map) {
    const size = topCount.length;
    if (size === 10 && (count < topCount[9] ||
        (count === topCount[9] && w > topWord[9]))) continue;
    let pos = size < 10 ? size : 9;
    while (pos > 0 && (topCount[pos - 1] < count ||
        (topCount[pos - 1] === count && topWord[pos - 1] > w))) pos--;
    topWord.splice(pos, 0, w);
    topCount.splice(pos, 0, count);
    if (topCount.length > 10) { topWord.pop(); topCount.pop(); }
  }
  let result = '';
  for (let i = 0; i < topCount.length; i++) {
    result += topWord[i] + ' ' + topCount[i] + '\n';
  }
  return result;
}

function countShortWords(): string {
  // Open-addressing hash table, three Int32 slots per entry in one array:
  // first-occurrence offset, hash, and (length << 20) | count. A zero
  // packed slot is empty. The hash is base 31 over letter values 1..26
  // starting from 1, which encodes words of up to 6 letters injectively
  // without overflowing 32 bits, so hash plus length proves equality for
  // them. Longer words are always confirmed byte by byte (native compare
  // from 16 letters up), so a hash collision can never merge two words.
  let cap = 65536;
  while (cap < n / 6 && cap < 262144) cap <<= 1;
  let mask = cap - 1;
  let tab = new Int32Array(cap * 3);
  let idxList = new Int32Array(cap); // slot of each distinct word, for the top ten
  let distinct = 0;
  let growAt = (cap * 0.6) | 0;
  // Words over 4095 letters or counts over 2^20 - 1 do not fit the packed
  // slot; they spill to these maps. Neither occurs in the stated tests,
  // but the program stays correct if they ever do.
  const spill = new Map<string, number>();
  const overflow = new Map<number, number>();

  function grow(): void {
    const old = tab;
    cap <<= 1;
    mask = cap - 1;
    growAt = (cap * 0.6) | 0;
    tab = new Int32Array(cap * 3);
    const newList = new Int32Array(cap);
    for (let k = 0; k < distinct; k++) {
      const i = idxList[k];
      const packed = old[i + 2];
      const h = old[i + 1];
      let idx = ((h ^ (h >>> 16)) & mask) * 3;
      while (tab[idx + 2] !== 0) idx = idx + 3 === tab.length ? 0 : idx + 3;
      tab[idx] = old[i];
      tab[idx + 1] = h;
      tab[idx + 2] = packed;
      newList[k] = idx;
    }
    idxList = newList;
  }

  function bump(idx: number, packed: number): void {
    if ((packed & 1048575) !== 1048575) {
      tab[idx + 2] = packed + 1;
    } else {
      const start = tab[idx];
      overflow.set(start, (overflow.get(start) || 0) + 1);
    }
  }

  function addWord(start: number, len: number, h: number): void {
    if (len > 4095) {
      const w = buf.toString('latin1', start, start + len);
      spill.set(w, (spill.get(w) || 0) + 1);
      return;
    }
    let idx = ((h ^ (h >>> 16)) & mask) * 3;
    for (;;) {
      const packed = tab[idx + 2];
      if (packed === 0) {
        if (distinct >= growAt) {
          grow();
          idx = ((h ^ (h >>> 16)) & mask) * 3;
          while (tab[idx + 2] !== 0) idx = idx + 3 === tab.length ? 0 : idx + 3;
        }
        tab[idx] = start;
        tab[idx + 1] = h;
        tab[idx + 2] = (len << 20) | 1;
        idxList[distinct++] = idx;
        return;
      }
      if ((packed >>> 20) === len && tab[idx + 1] === h) {
        if (len <= 6) { bump(idx, packed); return; }
        const s = tab[idx];
        if (len >= 16) {
          if (buf.compare(buf, start, start + len, s, s + len) === 0) {
            bump(idx, packed);
            return;
          }
        } else {
          let j = 0;
          while (j < len && buf[s + j] === buf[start + j]) j++;
          if (j === len) { bump(idx, packed); return; }
        }
      }
      idx = idx + 3 === tab.length ? 0 : idx + 3;
    }
  }

  // Single scan: a word is a maximal run of bytes a-z, everything else
  // (space, tab, LF, CR) separates. The hash is built during the scan.
  let wordStart = -1;
  let h = 1;
  for (let i = 0; i < n; i++) {
    const c = buf[i];
    if (c >= 97 && c <= 122) {
      if (wordStart < 0) { wordStart = i; h = 1; }
      h = ((h << 5) - h + (c - 96)) | 0;
    } else if (wordStart >= 0) {
      addWord(wordStart, i - wordStart, h);
      wordStart = -1;
    }
  }
  if (wordStart >= 0) addWord(wordStart, n - wordStart, h);

  if (spill.size > 0) {
    // Rare path: merge everything as strings and sort plainly.
    const all: [string, number][] = [...spill.entries()];
    for (let k = 0; k < distinct; k++) {
      const i = idxList[k];
      const packed = tab[i + 2];
      const start = tab[i];
      const extra = overflow.get(start) || 0;
      all.push([buf.toString('latin1', start, start + (packed >>> 20)),
        (packed & 1048575) + extra]);
    }
    all.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    let result = '';
    for (let i = 0; i < all.length && i < 10; i++) {
      result += all[i][0] + ' ' + all[i][1] + '\n';
    }
    return result;
  }

  // Keep the best ten: count descending, then word ascending byte by
  // byte (a word that begins another comes first, via the length check).
  function wordLess(aStart: number, aLen: number, bStart: number, bLen: number): boolean {
    const m = aLen < bLen ? aLen : bLen;
    for (let j = 0; j < m; j++) {
      const d = buf[aStart + j] - buf[bStart + j];
      if (d !== 0) return d < 0;
    }
    return aLen < bLen;
  }

  const topStart: number[] = [];
  const topLen: number[] = [];
  const topCount: number[] = [];
  for (let k = 0; k < distinct; k++) {
    const i = idxList[k];
    const packed = tab[i + 2];
    const len = packed >>> 20;
    const start = tab[i];
    const count = (packed & 1048575) + (overflow.get(start) || 0);
    const size = topCount.length;
    if (size === 10 && count < topCount[9]) continue;
    if (size === 10 && count === topCount[9] &&
        !wordLess(start, len, topStart[9], topLen[9])) continue;
    let pos = size < 10 ? size : 9;
    while (pos > 0) {
      const pc = topCount[pos - 1];
      if (pc > count) break;
      if (pc === count && wordLess(topStart[pos - 1], topLen[pos - 1], start, len)) break;
      pos--;
    }
    const newSize = size < 10 ? size + 1 : 10;
    for (let q = newSize - 1; q > pos; q--) {
      topStart[q] = topStart[q - 1];
      topLen[q] = topLen[q - 1];
      topCount[q] = topCount[q - 1];
    }
    topStart[pos] = start;
    topLen[pos] = len;
    topCount[pos] = count;
  }

  let result = '';
  for (let i = 0; i < topCount.length; i++) {
    result += buf.toString('latin1', topStart[i], topStart[i] + topLen[i]) +
      ' ' + topCount[i] + '\n';
  }
  return result;
}
