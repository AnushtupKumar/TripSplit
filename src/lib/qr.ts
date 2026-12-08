/**
 * Lightweight, zero-dependency QR Code generator (Byte mode, ECC Level L, Versions 1–6).
 * Sufficient for UPI deep links (e.g. upi://pay?pa=...&pn=...&am=...&cu=INR, ~60-110 bytes).
 */

interface VersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  eccCodewords: number;
  alignPositions: number[];
}

const VERSIONS: VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, eccCodewords: 7, alignPositions: [] },
  { version: 2, size: 25, dataCodewords: 34, eccCodewords: 10, alignPositions: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, eccCodewords: 15, alignPositions: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, eccCodewords: 20, alignPositions: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, eccCodewords: 26, alignPositions: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, eccCodewords: 18, alignPositions: [6, 34] },
];

// GF(256) with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, eccLen: number): Uint8Array {
  const gen = rsGeneratorPoly(eccLen);
  const res = new Uint8Array(data.length + eccLen);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
}

function encodeDataBits(bytes: Uint8Array, dataCodewords: number): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  // Byte mode indicator (0100) + 8-bit length
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const totalBits = dataCodewords * 8;
  const termLen = Math.min(4, totalBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(dataCodewords);
  for (let i = 0; i < bits.length / 8; i++) {
    let byte = 0;
    for (let j = 0; j < 8; j++) {
      byte = (byte << 1) | bits[i * 8 + j];
    }
    codewords[i] = byte;
  }

  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < dataCodewords; i++, p++) {
    codewords[i] = pads[p % 2];
  }
  return codewords;
}

// Precomputed format info bits for ECC Level L (01) and masks 0..7
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec =
    VERSIONS.find((v) => v.dataCodewords >= bytes.length + 2) ??
    VERSIONS[VERSIONS.length - 1];

  const trimmedBytes =
    bytes.length > spec.dataCodewords - 2
      ? bytes.slice(0, spec.dataCodewords - 2)
      : bytes;

  const data = encodeDataBits(trimmedBytes, spec.dataCodewords);

  // Version 6 has 2 blocks of 68 data + 18 ecc each; Versions 1-5 have 1 block
  let fullCodewords: number[] = [];
  if (spec.version === 6) {
    const b1 = data.slice(0, 68);
    const b2 = data.slice(68, 136);
    const e1 = rsEncode(b1, spec.eccCodewords);
    const e2 = rsEncode(b2, spec.eccCodewords);
    for (let i = 0; i < 68; i++) {
      fullCodewords.push(b1[i], b2[i]);
    }
    for (let i = 0; i < spec.eccCodewords; i++) {
      fullCodewords.push(e1[i], e2[i]);
    }
  } else {
    const ecc = rsEncode(data, spec.eccCodewords);
    fullCodewords = [...Array.from(data), ...Array.from(ecc)];
  }

  const n = spec.size;
  const grid: (boolean | null)[][] = Array.from({ length: n }, () =>
    Array<boolean | null>(n).fill(null)
  );
  const isFunction: boolean[][] = Array.from({ length: n }, () =>
    Array<boolean>(n).fill(false)
  );

  const setFunc = (r: number, c: number, val: boolean) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      grid[r][c] = val;
      isFunction[r][c] = true;
    }
  };

  // Finder patterns + separators
  const placeFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
        const inBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        const inSep = r === -1 || r === 7 || c === -1 || c === 7;
        setFunc(rr, cc, !inSep && (inBorder || inCenter));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Alignment patterns
  if (spec.alignPositions.length > 0) {
    for (const r0 of spec.alignPositions) {
      for (const c0 of spec.alignPositions) {
        if (isFunction[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const isEdge = Math.max(Math.abs(dr), Math.abs(dc)) === 2;
            const isCenter = dr === 0 && dc === 0;
            setFunc(r0 + dr, c0 + dc, isEdge || isCenter);
          }
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    if (!isFunction[6][i]) setFunc(6, i, i % 2 === 0);
    if (!isFunction[i][6]) setFunc(i, 6, i % 2 === 0);
  }

  // Dark module
  setFunc(n - 8, 8, true);

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (!isFunction[8][i]) setFunc(8, i, false);
    if (!isFunction[i][8]) setFunc(i, 8, false);
  }
  for (let i = n - 8; i < n; i++) {
    if (!isFunction[8][i]) setFunc(8, i, false);
    if (!isFunction[i][8]) setFunc(i, 8, false);
  }

  // Place data bits in zigzag
  const bitStream: number[] = [];
  for (const cw of fullCodewords) {
    for (let b = 7; b >= 0; b--) bitStream.push((cw >> b) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (!isFunction[r][c]) {
          const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          // Apply mask 0: (r + c) % 2 === 0
          const masked = ((r + c) % 2 === 0) ? bit === 0 : bit === 1;
          grid[r][c] = masked;
        }
      }
    }
    upward = !upward;
  }

  // Write format info for ECC L + mask 0
  const fmt = FORMAT_BITS_L[0];
  for (let i = 0; i < 15; i++) {
    const bit = ((fmt >> (14 - i)) & 1) === 1;
    // Top-left
    if (i < 6) grid[8][i] = bit;
    else if (i < 8) grid[8][i + 1] = bit;
    else if (i === 8) grid[7][8] = bit;
    else grid[14 - i][8] = bit;

    // Top-right & bottom-left
    if (i < 8) grid[n - 1 - i][8] = bit;
    else grid[8][n - 15 + i] = bit;
  }

  return grid.map((row) => row.map((cell) => Boolean(cell)));
}
