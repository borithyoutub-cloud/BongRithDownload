const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const zlib = require('node:zlib');

// Public wire constants for the v04.10.03 playback signing profile (matching openhongguo@0.4.1).
const APP_ID = '8662';
const PLAYBACK_V5_LICENSE = '646637794';
const PLAYBACK_V5_MAGIC = Buffer.from('2d4b4fca49750d433fb5ae2c226dcc56', 'hex');
const PLAYBACK_V5_SIGN_KEY = Buffer.from(
  'b23c2a470a20d105dc3f8c4438f8272ed46d6c89ffdcdedd5108698d26e9489d',
  'hex'
);
const PLAYBACK_V5_SBOX = Buffer.from(
  '53290fe9e51f316f90f74a7e034d367784ab49237cd0135cdc632c322fd3be0e2624a417ecd9151a7ff64f60730a87f9445ec6ada2f865d22b696c4188f24c0d' +
    'f37b75510b939f6bc2fe6883e68bc8c722181ba0bdb08c9871b50c9a16b46eea8eed20ba4b8a14e0fcf1468dbbef05a93e5a9d7dcf06898635c1fd99f5de287a' +
    '80c594daaab19b6279fbd75070cb52eb2555c456e39e7839853874e2f0013ac0b64742d8ca10e4b79c955de8b843ce4ed464a6a72ed508091c92e7b3eedd1e1d' +
    'd12afac321618fa3d65f9167c982f43d66a53c6a1997585b346dbf9672ff37cdbc073b2dae11453304df00815476b2a13fccdb30b957a8acafe1274002485912' +
    '38922563e36406d37a24100b7902a028044e218453c2a399199c9d13dc40c55ba67e502273850ebdc1a2e2188b8f2d9e3cb909b8c46a2a9f4a6dd93007eafa65' +
    'b7b3a881aa908cc74f0ad76bbbb58617c37012ca05a469fd44e62eecf1e4272ce860c0ae5eadf99b20d8f0234174006f3f110d7657d01645d4eff8f71471cbfe' +
    '1cb2f52648727bf3c9de55153e031b4d61757db63dbf7782eeafe9018a8891362fb14759ac32bab03b349aeb5a377c5156be4c8dfbe13a684bda39cf836697c8' +
    '94545fe0f2491acea9fc6252f4ff1e0fe72bd2df6e67a7f635e5bcc6d1a5dd951d89960887a18eb40c785cdb1f80ed42299333ab98cdd67f316cd54346585dcc' +
    'd759fb722789b08807cc0fda293f7e5e1819bb0353517020b31d3d00374952bea2c421e862040a9ec892a05b266b7a0d0cc316f483b81af39715657ffe32ad8d' +
    'e0c13077646035236ee5363e5f900e9a7cf850a81cd9960b6df73317226f99eaa6fff15cec34acb98246639b918ab2851466a7cdfc4ad1b52c2ae95a58d3734e' +
    '47ddd5b7560193f644ef9c408b7dee39b4d6aabf4de761e3252d4c7ba3843187745d55e6a5db05d42b45caed43c0c5d0b64bfa9d94a4a9d8f2f0e1a108dcfd28' +
    '8fd2bc1fc7bd675412138169cb09249875ba3b68cfb11180afae104fc9789571c6dfce02413886796ae21e3c488cc21b9f423a066c2eabf98e2fdeeb5776e4f5' +
    'd09a515ba58cbbab3e37b09fd4f6d9244df80512e84cd7956be301cf64f1429d58577cc241f3a2c655144f81aaf95a4e108da894b38970561ae9002619fbbac9' +
    '1fa922ed202bfc62cb08e0de2a7f3631435f8b47c8a3c563b4db4071ce74c46da6fa696a9e282d1e825d663b93bfd56c48dce1884bb10fccea063929f746443f' +
    'd830a4232e53da21a1f2d1bdfebc3a02c10a1b8ad31d04fd616590d272ac737e98eb33af60528716bee78ec0ee8699031177277d9cff32542c67caf5f4459168' +
    '1335ae0e178f3409a7803db83892dde5b9b7f0c750e24aef077badd678a09b850b84ec1597e4963cb5e675df1c0d6fb618496ecd76c35c798325590c2fb27a5e',
  'hex'
);

const BRANCH0_TT = new Uint32Array([
  0xebb64faf, 0x07aadcc2, 0xcf3187bf, 0xe01138ff, 0x6d0bfcff, 0x5a30a3be, 0xb41ad638, 0x34180eb8,
  0xf233eb6f, 0xb1a584cc, 0xccc30dc7, 0x47d1db51, 0xd55653de, 0x70a84fa1, 0x57473c12, 0xf76f0288,
  0x2c077f0a, 0xda0dcad0, 0xfbb86f6c, 0xfdc4cf00, 0x688a020d, 0xe676c6a6, 0x8cd6338b, 0x1a3c8d0e,
  0xcce8b06b, 0x6ad0ed0b, 0xa0522717, 0xdc71ac83, 0x2285db71, 0xd5b4dda6, 0x736f8650, 0x6560306c,
  0x617ce2a6, 0xe423417e, 0x0a40e143, 0x544e4032, 0x88dffb2a, 0x716c1ae0, 0x4c467a88, 0x05b23bb3,
  0xe1d0b866, 0xbaa3dcb8, 0xae3374d3, 0xc3381a50, 0x1702f75b, 0xfe6da368, 0xf0b4cf48, 0x4e0ffbb8,
  0x72aad10d, 0x26c53a3d, 0xf2bce0f6, 0xb4557581, 0x4a257fdd, 0x8c3182a2, 0xab0b3b86, 0x3d5dfb14,
  0x4f103634, 0xd37b52d7, 0x444eff16, 0xeb0a33d1, 0x6ca86f6e, 0x00284ba7, 0x08387cfa, 0x5fb37586,
]);

const BRANCH0_INIT = new Uint32Array([
  0x7aba4fc8, 0x67166507, 0x6403fa00, 0x340f512f,
  984304912, 3005047866, 2874125293, 2152413264,
]);

const F13_V5_IV = new Uint32Array([0x79e0f2fb, 0xc8b52570, 0xebc2f8cd, 0x7c104d93]);
const F13_V5_FINAL = new Uint32Array([0x19be4866, 0xe85986b4, 0xe19b326e, 0x71d1d7d4]);
const F13_V5_PAD = [0x84, 0x96, 0x77, 0x9d, 0xd4, 0x15, 0x0b, 0xf8];
const F13_V5_K = new Uint32Array([
  0xa7aefe20, 0x7149f1d6, 0x47e4ca07, 0xe9b58f67, 0x93b924de, 0xc614d0f5, 0x38afe0ef, 0xb2bbad73,
  0xe24444c3, 0x9d3aec9b, 0xdf7b37e4, 0xd8b16d40, 0xf8ac31b8, 0x76b9a90b, 0x31d833ee, 0x953fce64,
  0x6a6b2b48, 0x8c138276, 0x6d24a010, 0x18da124b, 0xbbeb82ee, 0x39f7ea56, 0x149f4fe1, 0x229946bc,
  0x0327f309, 0xf4f50e66, 0x62d569aa, 0x78419f92, 0x4db088a7, 0x7430a018, 0xf31d88f4, 0x2f4ed651,
  0x9b13fe59, 0x45c5910d, 0x374bf0ec, 0xd5a5b69e, 0xefaceb16, 0x714f4811, 0x4c98233b, 0xc9e6e7b1,
  0xd0623b3f, 0xdf5e4f6f, 0xccb31244, 0xaddab856, 0x6faf9c9e, 0x62804e10, 0x6fa7e29d, 0x7e429d51,
  0xcdb31e01, 0xb339e419, 0xe497a8a3, 0xebeca6bc, 0x1746cd57, 0xfbf4f54a, 0xd5ea2a8b, 0xb4f02ed2,
  0x0512b192, 0xefad4d29, 0xd59bec05, 0x2a1436e2, 0xfaea73c1, 0x1ebdbae8, 0x8ff257bd, 0x2d59351d,
]);
const F13_V5_ORDER = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  0, 10, 5, 14, 3, 4, 15, 13, 6, 1, 12, 8, 9, 7, 11, 2,
  8, 10, 3, 1, 14, 3, 7, 2, 5, 0, 13, 9, 11, 4, 15, 12,
  8, 9, 15, 10, 2, 6, 5, 13, 13, 1, 7, 3, 11, 14, 4, 12,
];
const F13_V5_SHIFT = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MEDUSA_DEVICE_STATUS = 369;
const MEDUSA_DEVICE_FLAGS = Buffer.from([0x04, 0x05, 0, 0, 0, 0, 0, 0]);
const MEDUSA_EMULATOR_FLAGS = Buffer.from([0x08, 0, 0, 0, 0, 0, 0, 0]);
const MEDUSA_INSTALL_ANCHOR = 1795440816000;
const MEDUSA_NOT_SET = '!notset!';
const MEDUSA_NO_PERM = '!noperm!';
const MEDUSA_NO_PERM_INT = -888888;
const MEDUSA_UNSET_INT = -999999;
const MEDUSA_UNSET_COUNTER = 694367;
const MEDUSA_V5_JSON =
  '{"cmr":16777216,"cmr2":16777216,"un_h":2398682137,"vpn":0,"sts":27,"kd":0,"fkd":1963693275,"pd":1442983616,"lp":"2|520830913092|521433182354|2078052786776|1081701896","fl":"0|0|2523408538|2586339478|997724116|0|0|0|0|606600138","dyn":"","do":0,"tk":true}';

const VIDEO_TAB_USER_AGENT =
  'com.phoenix.read/73932 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3; Cronet/TTNetVersion:04657795 2026-01-23 QuicVersion:c67e9834 2025-09-08)';

// Process-scoped environment values matching openhongguo's processMedusaEnv().
const PROCESS_ENV = (() => {
  const rnd = crypto.randomBytes(8);
  return {
    launchMillis: Date.now() - 5000,
    pid: 3000 + (rnd.readUInt32LE(0) % 25000),
    ppid: 500 + (rnd.readUInt32LE(4) % 700),
    clock18: 766353820,
    clock19: 16,
    clock20: -1072050540,
    counter: 20 + (rnd[0] % 100),
  };
})();

function nextMedusaCount() {
  PROCESS_ENV.counter += 1;
  return PROCESS_ENV.counter;
}

function rol32(value, count) {
  const n = count & 31;
  if (n === 0) return value >>> 0;
  return ((value << n) | (value >>> (32 - n))) >>> 0;
}

function ror32(value, count) {
  const n = count & 31;
  if (n === 0) return value >>> 0;
  return ((value >>> n) | (value << (32 - n))) >>> 0;
}

function ror8(value, count) {
  const n = count & 7;
  return ((value >>> n) | (value << (8 - n))) & 0xff;
}

const MASK64 = 0xffffffffffffffffn;
function ror64(value, count) {
  const n = BigInt(count) & 63n;
  const v = BigInt(value) & MASK64;
  if (n === 0n) return v;
  return ((v >> n) | (v << (64n - n))) & MASK64;
}

function le32(value) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(value >>> 0, 0);
  return b;
}

function md5Raw(buf) {
  return crypto.createHash('md5').update(buf).digest();
}

function getIV(iv, data) {
  let value = iv >>> 0;
  for (let i = 0; i < data.length; i++) {
    const b = data[i];
    if ((i & 1) === 0) {
      value = (((value >>> 4) ^ value ^ (value << 6)) ^ b) >>> 0;
    } else {
      const inner = (((value >>> 7) ^ value) ^ (b | (value << 12))) >>> 0;
      value = (~inner) >>> 0;
    }
  }
  return value >>> 0;
}

function sm3Pad(msg) {
  const bitLen = BigInt(msg.length) * 8n;
  const padLen = (64 - ((msg.length + 1 + 8) % 64)) % 64;
  const out = Buffer.alloc(msg.length + 1 + padLen + 8);
  msg.copy(out, 0);
  out[msg.length] = 0x80;
  out.writeBigUInt64BE(bitLen, out.length - 8);
  return out;
}

function sm3P0(x) {
  return (x ^ rol32(x, 9) ^ rol32(x, 17)) >>> 0;
}
function sm3P1(x) {
  return (x ^ rol32(x, 15) ^ rol32(x, 23)) >>> 0;
}
function sm3FF(j, x, y, z) {
  if (j < 16) return (x ^ y ^ z) >>> 0;
  return ((x & y) | (x & z) | (y & z)) >>> 0;
}
function sm3GG(j, x, y, z) {
  if (j < 16) return (x ^ y ^ z) >>> 0;
  return ((x & y) | ((~x) & z)) >>> 0;
}

function sm3Sum(msg) {
  const h = new Uint32Array([
    0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600,
    0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e,
  ]);
  const padded = sm3Pad(Buffer.isBuffer(msg) ? msg : Buffer.from(msg));
  const w = new Uint32Array(68);
  const wp = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = padded.readUInt32BE(off + i * 4);
    }
    for (let j = 16; j < 68; j++) {
      const x = (w[j - 16] ^ w[j - 9] ^ rol32(w[j - 3], 15)) >>> 0;
      w[j] = (sm3P1(x) ^ rol32(w[j - 13], 7) ^ w[j - 6]) >>> 0;
    }
    for (let j = 0; j < 64; j++) {
      wp[j] = (w[j] ^ w[j + 4]) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let j = 0; j < 64; j++) {
      const tj = j < 16 ? 0x79cc4519 : 0x7a879d8a;
      const ss1 = rol32((rol32(a, 12) + e + rol32(tj, j)) >>> 0, 7);
      const ss2 = (ss1 ^ rol32(a, 12)) >>> 0;
      const tt1 = (sm3FF(j, a, b, c) + d + ss2 + wp[j]) >>> 0;
      const tt2 = (sm3GG(j, e, f, g) + hh + ss1 + w[j]) >>> 0;
      d = c;
      c = rol32(b, 9);
      b = a;
      a = tt1;
      hh = g;
      g = rol32(f, 19);
      f = e;
      e = sm3P0(tt2);
    }
    h[0] = (h[0] ^ a) >>> 0;
    h[1] = (h[1] ^ b) >>> 0;
    h[2] = (h[2] ^ c) >>> 0;
    h[3] = (h[3] ^ d) >>> 0;
    h[4] = (h[4] ^ e) >>> 0;
    h[5] = (h[5] ^ f) >>> 0;
    h[6] = (h[6] ^ g) >>> 0;
    h[7] = (h[7] ^ hh) >>> 0;
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) {
    out.writeUInt32BE(h[i], i * 4);
  }
  return out;
}

function expandWords(data) {
  const di = [];
  for (let off = 0; off + 4 <= data.length; off += 4) {
    di.push(data.readUInt32BE(off));
  }
  let di0 = di[0];
  for (let i = 0; i < 112; i++) {
    const di1 = di[i + 1];
    const di14 = di[i + 14];
    const r1 = (rol32(di1, 14) ^ rol32(di1, 25) ^ (di1 >>> 3)) >>> 0;
    const r2 = (rol32(di14, 13) ^ rol32(di14, 15) ^ (di14 >>> 10)) >>> 0;
    di.push((di0 + di[i + 9] + r1 + r2) >>> 0);
    di0 = di1;
  }
  return di;
}

function mixRounds(stateArr, rounds, di, tt, ivV1) {
  let state = Array.from(stateArr);
  for (let i = 0; i < rounds[0]; i++) {
    const base = (ivV1 + i) >>> 0;
    const w = di[base & 127];
    const idx = (k) => rounds[k];
    const n1 = (((state[idx(3)] ^ state[idx(4)]) & state[idx(1)]) ^ state[idx(3)]) >>> 0;
    const n2 = (rol32(state[idx(1)], 26) ^ rol32(state[idx(1)], 21) ^ rol32(state[idx(1)], 7)) >>> 0;
    const n4 = (w + n1 + n2 + tt[base & 63] + state[idx(5)]) >>> 0;
    const n5 = (rol32(state[idx(2)], 30) ^ rol32(state[idx(2)], 19) ^ rol32(state[idx(2)], 10)) >>> 0;
    const n6 = ((state[idx(2)] & state[idx(6)]) | ((state[idx(2)] | state[idx(6)]) & state[idx(7)])) >>> 0;
    const n7 = (n5 + n6) >>> 0;
    const old = state[idx(9)];
    const last = state[state.length - 1];
    state = [last, ...state.slice(0, state.length - 1)];
    state[idx(10)] = (n7 + n4) >>> 0;
    state[idx(8)] = (old + n4) >>> 0;
  }
  return state;
}

function f13V5Tail(head) {
  let h = 0x20220420 >>> 0;
  for (let i = 0; i < 8; i++) {
    const cb = head[i];
    if ((i & 1) === 0) {
      h = ((h << 7) ^ cb ^ (h >>> 3) ^ h) >>> 0;
    } else {
      h = (~((((h << 11) | cb) ^ (h >>> 5) ^ h) >>> 0)) >>> 0;
    }
  }
  const out = le32(h);
  out[0] &= 0xdb;
  out[3] ^= 1;
  return out;
}

function f13V5HeadMD5(querySM3, bodyMD5, ts) {
  const inp = Buffer.concat([querySM3, bodyMD5, le32(ts)]);
  const w = (at) => inp.readUInt32LE(at);
  const pad = Buffer.from(F13_V5_PAD.map((b) => ror8(b, (ts - 1) & 7)));
  const m = [
    w(36), w(32), pad.readUInt32LE(0), w(24),
    w(40), w(28), pad.readUInt32LE(4), w(44),
    w(0), w(4), w(8), 0x1a0,
    w(48), w(16), w(20), w(12),
  ];
  const iv = new Uint32Array(4);
  for (let i = 0; i < 4; i++) {
    iv[i] = ror32(F13_V5_IV[i], (ts + 2) & 31);
  }
  let [a, b, c, d] = iv;
  for (let i = 0; i < 64; i++) {
    const q = Math.floor(i / 16);
    let f;
    if (q === 0) f = (d ^ (b & (c ^ d))) >>> 0;
    else if (q === 1) f = (c ^ (d & (b ^ c))) >>> 0;
    else if (q === 2) f = (b ^ c ^ d) >>> 0;
    else f = (c ^ (b | (~d))) >>> 0;
    const k = ror32(F13_V5_K[i], (ts + 3 + q) & 31);
    const x = (a + f + m[F13_V5_ORDER[i]] + k) >>> 0;
    const nb = (b + rol32(x, F13_V5_SHIFT[i])) >>> 0;
    a = d;
    d = c;
    c = b;
    b = nb;
  }
  const state = [a, b, c, d];
  const out = Buffer.alloc(16);
  for (let i = 0; i < 4; i++) {
    out.writeUInt32LE((((iv[i] + state[i]) >>> 0) ^ ror32(F13_V5_FINAL[i], (ts + 8) & 31)) >>> 0, i * 4);
  }
  return out;
}

function f13V5HeadSHA(querySM3, bodyMD5, ts) {
  const seed = 0x9d4a97c2 >>> 0;
  const count = (seed + ts) >>> 0;
  const table = new Uint32Array(BRANCH0_TT.length);
  for (let i = 0; i < BRANCH0_TT.length; i++) {
    table[i] = ror32(BRANCH0_TT[i], (count + 1) >>> 0);
  }
  const pad = Buffer.from([0xfa, 0x45, 0x61, 0xd7]);
  for (let i = 0; i < pad.length; i++) {
    const v = pad[i];
    pad[i] = ((v | (v << 8)) >>> ((count + 2) & 7)) & 0xff;
  }
  const words = expandWords(
    Buffer.concat([querySM3, bodyMD5, le32(ts), pad, Buffer.from([0, 0, 0, 0, 0, 0, 1, 0xa0])])
  );
  const initial = new Uint32Array(BRANCH0_INIT.length);
  for (let i = 0; i < BRANCH0_INIT.length; i++) {
    initial[i] = ror32(BRANCH0_INIT[i], count);
  }
  const state = mixRounds(initial, [96, 1, 3, 4, 0, 6, 5, 2, 0, 7, 7], words, table, seed);
  const result = Buffer.alloc(32);
  for (let i = 0; i < state.length; i++) {
    result.writeUInt32BE((state[i] + initial[i]) >>> 0, i * 4);
  }
  const out = Buffer.alloc(16);
  for (let i = 0; i < 16; i++) {
    out[i] = result[i] ^ result[i + 16];
  }
  return out;
}

function f13V5Variant(querySM3, bodyMD5, ts) {
  return getIV(getIV(getIV(0x20230928, querySM3), bodyMD5), le32(ts)) & 15;
}

function f13V5(querySM3, bodyMD5, ts) {
  const variant = f13V5Variant(querySM3, bodyMD5, ts);
  let head;
  if (variant === 5) {
    head = f13V5HeadMD5(querySM3, bodyMD5, ts);
  } else if (variant === 12) {
    head = f13V5HeadSHA(querySM3, bodyMD5, ts);
  } else {
    return null;
  }
  return Buffer.concat([head, f13V5Tail(head)]);
}

function zigzag(value) {
  const v = BigInt(value);
  return ((v << 1n) ^ (v >> 63n)) & MASK64;
}

function varint(value) {
  let v = BigInt(value) & MASK64;
  const out = [];
  while (v > 127n) {
    out.push(Number(v & 127n) | 128);
    v >>= 7n;
  }
  out.push(Number(v));
  return Buffer.from(out);
}

function protoKey(tag, wire) {
  return varint((BigInt(tag) << 3n) | BigInt(wire));
}

function protoBytes(tag, body) {
  if (!body || body.length === 0) return Buffer.alloc(0);
  return Buffer.concat([protoKey(tag, 2), varint(body.length), body]);
}

function protoEmpty(tag) {
  return Buffer.concat([protoKey(tag, 2), Buffer.from([0])]);
}

function protoString(tag, s) {
  return protoBytes(tag, Buffer.from(String(s || ''), 'utf8'));
}

function protoSInt(tag, value) {
  return Buffer.concat([protoKey(tag, 0), varint(zigzag(value))]);
}

function protoFloat(tag, value) {
  const b = Buffer.alloc(4);
  b.writeFloatLE(Number(value), 0);
  return Buffer.concat([protoKey(tag, 5), b]);
}

function xmxor(data, key) {
  const n = data.length;
  const encoded = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    const at = (i * 4) & 28;
    const d0 = key[at];
    const d1 = key[at + 1];
    let d2 = (((data[i] << 4) | (data[i] >>> 4)) + d0) & 0xff;
    d2 = ((~d2) ^ d1) & 0xff;
    d2 = ((d2 << 3) | (d2 >>> 5)) & 0xff;
    d2 = (d2 + d1) & 0xff;
    d2 = (d2 ^ d0) & 0xff;
    encoded[n - i - 1] = (~d2) & 0xff;
  }
  const last = encoded[n - 1] ^ encoded[n - 2];
  const first = encoded[0];
  encoded[0] = ((~last) + first) & 0xff;
  encoded[1] = ((encoded[0] ^ encoded[n - 1] ^ 254) + encoded[1]) & 0xff;
  const shifted = ((encoded[1] << 3) | (encoded[1] >>> 5)) & 0xff;
  const fix2 = ((last - first) ^ (shifted ^ 2)) & 0xff;
  encoded[2] = (encoded[2] + fix2) & 0xff;
  for (let i = 0; i < n - 4; i++) {
    const sh = ((encoded[i + 2] << 3) | (encoded[i + 2] >>> 5)) & 0xff;
    const temp = (sh ^ encoded[i + 1] ^ ((i + 3) & 0xff)) & 0xff;
    encoded[i + 3] = ((~temp) + encoded[i + 3]) & 0xff;
  }
  encoded[n - 1] ^= encoded[n - 2];
  let sum = 0;
  for (let i = 1; i < n; i++) sum = (sum + encoded[i]) >>> 0;
  encoded[0] = ((encoded[0] ^ encoded[1]) + (sum & 0xff)) & 0xff;
  return encoded;
}

function keyHash(signKey, random) {
  const buf = Buffer.concat([signKey, le32(random), signKey]);
  const hash = sm3Sum(buf);
  const d1 = (random >>> 16) & 255;
  let d2 = ((d1 << 11) | (random >>> 24)) >>> 0;
  d2 = (d2 ^ (d1 >>> 5)) >>> 0;
  d2 = (d2 ^ d1) >>> 0;
  d2 = (~d2) >>> 0;
  return { hash, seed: le32(d2) };
}

function xorBytes(a, b) {
  const out = Buffer.from(a);
  for (let i = 0; i < out.length; i++) {
    out[i] ^= b[i % b.length];
  }
  return out;
}

function expandAESWith(key, init, box) {
  const le = le32(init);
  const initial = Buffer.concat([le, le, le, le]);
  const expanded = Buffer.concat([xorBytes(initial, key), Buffer.alloc(32)]);
  let rounds = 8;
  for (let i = 4; i < 12; i++) {
    const at = 4 * (i - 1);
    let a = expanded[at],
      b = expanded[at + 1],
      c = expanded[at + 2],
      d = expanded[at + 3];
    if ((i & 3) === 0) {
      const t = ((init >>> (rounds & 24)) ^ box[b]) & 255;
      b = box[c];
      c = box[d];
      d = box[a];
      a = t;
    }
    rounds += 2;
    expanded[at + 4] = a ^ expanded[at - 12];
    expanded[at + 5] = b ^ expanded[at - 11];
    expanded[at + 6] = c ^ expanded[at - 10];
    expanded[at + 7] = d ^ expanded[at - 9];
  }
  const keys = [];
  for (let i = 0; i < 12; i++) {
    keys.push(expanded.subarray(i * 4, i * 4 + 4));
  }
  return keys;
}

function aesBlock(cipher, value) {
  let state = [
    Buffer.from(value.subarray(0, 4)),
    Buffer.from(value.subarray(4, 8)),
    Buffer.from(value.subarray(8, 12)),
    Buffer.from(value.subarray(12, 16)),
  ];
  const addCon = (keysSlice) => {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        state[i][j] ^= keysSlice[i][cipher.con2[j]];
      }
    }
  };
  const sub = () => {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        state[i][j] = cipher.box[state[i][j]];
      }
    }
    const old = state.map((r) => Buffer.from(r));
    for (let i = 0; i < 4; i++) {
      state[i] = old[cipher.con2[i]];
    }
  };
  const shift = () => {
    const flat = Buffer.concat(state);
    for (let i = 0; i < 16; i++) {
      state[Math.floor(i / 4)][i % 4] = flat[cipher.order[i]];
    }
  };
  const shiftCon = () => {
    const old = state.map((r) => Buffer.from(r));
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        state[i][j] = old[i][cipher.con2[j]];
      }
    }
  };
  const xt = (x) => ((x << 1) ^ (x & 128 ? 0x1b : 0)) & 0xff;
  const mixColumns = () => {
    for (let i = 0; i < 4; i++) {
      const t = state[0][i] ^ state[1][i] ^ state[2][i] ^ state[3][i];
      const u = state[0][i];
      state[0][i] ^= t ^ xt(state[0][i] ^ state[1][i]);
      state[1][i] ^= t ^ xt(state[1][i] ^ state[2][i]);
      state[2][i] ^= t ^ xt(state[2][i] ^ state[3][i]);
      state[3][i] ^= t ^ xt(state[3][i] ^ u);
    }
  };

  addCon(cipher.keys.slice(0, 4));
  for (let i = 1; i < 3; i++) {
    sub();
    shift();
    if (i === 1) {
      shiftCon();
      mixColumns();
    }
    addCon(cipher.keys.slice(i * 4, i * 4 + 4));
  }
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      state[i][j] ^= cipher.keys[4 + i][j];
    }
  }
  return Buffer.concat(state);
}

function encryptPlaybackV5(data, key, iv, timestamp) {
  const word = (timestamp & 3) >>> 0;
  const box = PLAYBACK_V5_SBOX.subarray(word * 256, (word + 1) * 256);
  const initial = [0xbbb5de72, 0xd4638d5b, 0x92a5f73b, 0x89f8a1c9][word];
  const cipher = {
    box,
    con2: [
      [2, 0, 3, 1],
      [1, 3, 2, 0],
      [3, 2, 1, 0],
      [2, 3, 1, 0],
    ][word],
    order: [
      [0, 9, 14, 15, 4, 13, 2, 7, 8, 1, 6, 3, 12, 5, 10, 11],
      [0, 9, 14, 11, 4, 13, 2, 3, 8, 1, 6, 15, 12, 5, 10, 7],
      [0, 9, 14, 3, 4, 13, 2, 15, 8, 1, 6, 11, 12, 5, 10, 7],
      [0, 9, 14, 15, 4, 13, 2, 3, 8, 1, 6, 11, 12, 5, 10, 7],
    ][word],
    keys: expandAESWith(key, initial, box),
  };
  const wire = [6, 5, 3, 4, 2, 7, 1, 0];
  const compact = [1, 7, 3, 6, 2, 0, 4, 5];
  const plain = Buffer.alloc(32);
  for (let i = 0; i < 31; i++) {
    for (let j = 0; j < 8; j++) {
      const at = i * 8 + j;
      if (at < data.length) {
        plain[i] |= ((data[at] >>> wire[j]) & 1) << compact[j];
      }
    }
  }
  plain[31] = 1;
  const first = aesBlock(cipher, xorBytes(plain.subarray(0, 16), iv));
  const second = aesBlock(cipher, xorBytes(plain.subarray(16, 32), first));
  const bits = Buffer.concat([first, second]);
  const out = Buffer.from(data);
  for (let i = 0; i < 31; i++) {
    for (let j = 0; j < 8; j++) {
      const at = i * 8 + j;
      if (at < out.length) {
        out[at] = (out[at] & ~(1 << wire[j])) | (((bits[i] >>> compact[j]) & 1) << wire[j]);
      }
    }
  }
  return Buffer.concat([Buffer.from([bits[31]]), out]);
}

function diffuse(words) {
  const table = [words[0]];
  let b0 = words[0];
  let b8 = words[1];
  const queue = [words[2], words[3]];
  for (let i = 0n; i < 34n; i++) {
    let x8 = (ror64(b8, 8n) + b0) & MASK64;
    x8 ^= i;
    queue.push(x8);
    x8 ^= ror64(b0, 61n);
    table.push(x8);
    b0 = x8;
    b8 = queue.shift();
  }
  return table;
}

function playbackV5Helios(ts, random) {
  const seed = md5Raw(Buffer.concat([le32(random), Buffer.from(APP_ID)]));
  const ascii = Buffer.from(seed.toString('hex'), 'utf8');
  const words = [];
  for (let i = 0; i < 4; i++) {
    words.push(ascii.readBigUInt64LE(i * 8));
  }
  const table = diffuse(words);
  const rawText = Buffer.from(`${ts}-${PLAYBACK_V5_LICENSE}-${APP_ID}`, 'utf8');
  const padding = 16 - (rawText.length % 16);
  const text = Buffer.concat([rawText, Buffer.alloc(padding, padding)]);
  const out = [le32(random)];
  for (let at = 0; at < text.length; at += 16) {
    let a = text.readBigUInt64LE(at);
    let b = text.readBigUInt64LE(at + 8);
    for (let k = 0; k < 34; k++) {
      b = (table[k] ^ ((a + ror64(b, 8n)) & MASK64)) & MASK64;
      a = (b ^ ror64(a, 61n)) & MASK64;
    }
    const block = Buffer.alloc(16);
    block.writeBigUInt64LE(a, 0);
    block.writeBigUInt64LE(b, 8);
    out.push(block);
  }
  return Buffer.concat(out).toString('base64');
}

function encodeComponent(s) {
  const unreserved = "-_.!~*'()";
  let out = '';
  const buf = Buffer.from(String(s ?? ''), 'utf8');
  for (const c of buf) {
    const ch = String.fromCharCode(c);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || unreserved.includes(ch)) {
      out += ch;
    } else {
      out += '%' + c.toString(16).toUpperCase().padStart(2, '0');
    }
  }
  return out;
}

function encodeQuery(pairs) {
  return pairs.map(([k, v]) => `${encodeComponent(k)}=${encodeComponent(v)}`).join('&');
}

function queryValue(query, key) {
  const sp = new URLSearchParams(query);
  return sp.get(key) || '';
}

function getHeaderCI(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const needle = String(name).toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === needle && v !== undefined && v !== null) {
      return String(v);
    }
  }
  return '';
}

function medusaDeviceOf(query, deviceID) {
  const model = queryValue(query, 'device_type');
  if (!model) return null;

  const h = crypto.createHash('sha256').update(`medusa-device\x00${deviceID}`).digest();
  const pick = (i, n) => h.readUInt32LE(i * 4) % n;
  const storage = [106.83, 108.57, 229.36, 233.91, 487.62][pick(0, 5)] + pick(1, 400) / 1000;
  const memory = [5.37, 7.42, 11.18, 15.07][pick(2, 4)] + pick(3, 90) / 1000;
  const day = 24 * 60 * 60 * 1000;

  return {
    appVersion: queryValue(query, 'version_name'),
    model,
    brand: queryValue(query, 'device_brand'),
    osVersion: queryValue(query, 'os_version'),
    installMillis: MEDUSA_INSTALL_ANCHOR - day - pick(4, 20 * day),
    storageGB: storage,
    storageFreeGB: storage * (0.25 + pick(5, 500) / 1000),
    memoryGB: memory,
    memoryFreeGB: 0.35 + pick(6, 900) / 1000,
  };
}

function medusaV5DeviceBlock(deviceID, device, nowMillis) {
  const str = (tag, s) => protoString(tag, s || MEDUSA_NOT_SET);
  return Buffer.concat([
    protoSInt(1, 1),
    protoString(3, APP_ID),
    protoString(4, deviceID),
    protoString(5, MEDUSA_NOT_SET),
    protoString(6, MEDUSA_NO_PERM),
    protoSInt(7, MEDUSA_NO_PERM_INT),
    protoSInt(8, MEDUSA_NO_PERM_INT),
    protoSInt(9, 2),
    protoSInt(10, MEDUSA_NO_PERM_INT),
    protoString(11, MEDUSA_NOT_SET),
    protoString(12, 'Asia/Shanghai,8'),
    protoString(13, 'zh_CN'),
    protoSInt(14, 8),
    protoFloat(16, device.storageGB),
    protoFloat(17, device.storageFreeGB),
    protoFloat(18, device.memoryGB),
    protoFloat(19, device.memoryFreeGB),
    protoFloat(20, device.storageGB * 2),
    protoFloat(21, device.storageFreeGB * 2),
    str(22, device.osVersion),
    protoSInt(23, 60),
    protoSInt(24, 10),
    protoSInt(25, device.installMillis),
    protoSInt(26, PROCESS_ENV.launchMillis + 540),
    protoSInt(27, device.installMillis),
    protoSInt(28, nowMillis),
    protoSInt(29, 1),
    str(30, device.model),
    str(31, device.brand),
    protoString(32, MEDUSA_NOT_SET),
    protoString(33, MEDUSA_NOT_SET),
    protoString(34, MEDUSA_NOT_SET),
    str(35, device.brand),
    protoString(36, MEDUSA_NOT_SET),
    protoSInt(38, 3),
    protoSInt(40, PROCESS_ENV.launchMillis),
  ]);
}

function medusaV5FallbackDeviceBlock(deviceID) {
  const parts = [protoSInt(1, 1), protoString(3, APP_ID), protoString(4, deviceID)];
  for (let tag = 5; tag <= 40; tag++) {
    if (tag === 5 || tag === 6 || (tag >= 11 && tag <= 13) || tag === 15 || tag === 22 || (tag >= 30 && tag <= 37)) {
      parts.push(protoString(tag, MEDUSA_NOT_SET));
    } else if ((tag >= 7 && tag <= 10) || tag === 14 || (tag >= 23 && tag <= 25) || tag === 27 || tag === 29 || tag === 38) {
      parts.push(protoSInt(tag, MEDUSA_UNSET_INT));
    } else if (tag >= 16 && tag <= 21) {
      parts.push(protoFloat(tag, MEDUSA_UNSET_INT));
    } else if (tag === 26 || tag === 28 || tag === 40) {
      parts.push(protoSInt(tag, PROCESS_ENV.launchMillis));
    }
  }
  return Buffer.concat(parts);
}

/**
 * Builds an x-medusa header matching openhongguo@0.4.1's real-device v04.10.03 format
 * (field 21 = 369, real-device flags [0x04, 0x05, ...], f13V5 variants 5 & 12).
 * Returns null if (query, bodyBuf, ts) selects an unsupported f13V5 variant.
 */
function assembleMedusaV5(query, bodyBuf, ts) {
  const tsU32 = ts >>> 0;
  const querySM3 = sm3Sum(Buffer.from(query, 'utf8'));
  const bodyMD5 = bodyBuf ? md5Raw(bodyBuf) : Buffer.alloc(16, 0);
  const digest = f13V5(querySM3, bodyMD5, tsU32);
  if (!digest) return null;

  const deviceID = queryValue(query, 'device_id');
  const channel = queryValue(query, 'channel') || 'xiaomi_8662_64';
  const device = medusaDeviceOf(query, deviceID);
  const flags = device ? MEDUSA_DEVICE_FLAGS : MEDUSA_EMULATOR_FLAGS;

  const rbuf = crypto.randomBytes(12);
  const msgRnd = rbuf.readUInt32LE(0) & 0x7fffffff;
  const keyRnd = rbuf.readUInt32LE(4) & 0x7fffffff;
  const packedRnd = rbuf.readUInt32LE(8) & 0x7fffffff;

  let counters;
  let appVersion = Buffer.alloc(0);
  let envBlock;

  if (device) {
    counters = Buffer.concat([
      protoSInt(1, nextMedusaCount()),
      protoSInt(2, 5),
      protoSInt(3, MEDUSA_UNSET_COUNTER),
      protoSInt(5, MEDUSA_UNSET_COUNTER),
    ]);
    appVersion = protoString(7, device.appVersion);
    const uptime = Math.max(1, tsU32 - Math.floor(PROCESS_ENV.launchMillis / 1000));
    envBlock = Buffer.concat([
      protoSInt(1, uptime),
      protoString(6, 'v04.10.03.04-bugfix'),
      protoSInt(7, PROCESS_ENV.pid),
      protoString(8, channel),
      protoBytes(12, medusaV5DeviceBlock(deviceID, device, tsU32 * 1000 + (msgRnd % 1000))),
      protoEmpty(13),
      protoString(14, device.appVersion || MEDUSA_NOT_SET),
      protoSInt(15, PROCESS_ENV.ppid),
      protoSInt(18, tsU32 + PROCESS_ENV.clock18),
      protoSInt(19, tsU32 + PROCESS_ENV.clock19),
      protoSInt(20, tsU32 + PROCESS_ENV.clock20),
    ]);
  } else {
    counters = Buffer.concat([
      protoSInt(1, MEDUSA_UNSET_COUNTER),
      protoSInt(2, MEDUSA_UNSET_COUNTER),
      protoSInt(3, MEDUSA_UNSET_COUNTER),
      protoSInt(5, MEDUSA_UNSET_COUNTER),
    ]);
    envBlock = Buffer.concat([
      protoString(6, 'v04.10.03.04-bugfix'),
      protoSInt(7, PROCESS_ENV.pid),
      protoString(8, channel),
      protoBytes(12, medusaV5FallbackDeviceBlock(deviceID)),
      protoEmpty(13),
      protoString(14, MEDUSA_NOT_SET),
      protoSInt(15, PROCESS_ENV.ppid),
      protoSInt(18, tsU32 + PROCESS_ENV.clock18),
      protoSInt(19, tsU32 + PROCESS_ENV.clock19),
      protoSInt(20, tsU32 + PROCESS_ENV.clock20),
    ]);
  }

  const message = Buffer.concat([
    protoBytes(1, PLAYBACK_V5_MAGIC),
    protoSInt(2, 5),
    protoSInt(3, msgRnd),
    protoString(4, APP_ID),
    protoString(5, deviceID),
    protoString(6, PLAYBACK_V5_LICENSE),
    appVersion,
    protoString(8, 'v04.10.03-ml-android'),
    protoSInt(9, 0x040a0300),
    protoBytes(10, flags),
    protoSInt(12, tsU32),
    protoBytes(13, digest),
    protoBytes(14, querySM3.subarray(0, 6)),
    protoBytes(15, counters),
    protoSInt(17, tsU32),
    protoString(20, 'none'),
    protoSInt(21, MEDUSA_DEVICE_STATUS),
    protoBytes(23, envBlock),
    protoString(24, MEDUSA_V5_JSON),
  ]);

  const { hash, seed: mask } = keyHash(PLAYBACK_V5_SIGN_KEY, keyRnd);
  const transformed = Buffer.concat([flags, xmxor(message, hash)]);
  for (let i = 0, j = transformed.length - 1; i < j; i++, j--) {
    const tmp = transformed[i];
    transformed[i] = transformed[j];
    transformed[j] = tmp;
  }
  for (let i = 0; i < transformed.length; i++) {
    transformed[i] ^= mask[(~i) & 3];
  }
  const check = (0x18000001 | ((querySM3[0] & 63) << 14) | ((digest[0] & 63) << 8)) >>> 0;
  const packed = Buffer.concat([
    Buffer.from([0xca]),
    le32(packedRnd),
    le32(check),
    transformed,
    Buffer.from([(keyRnd >>> 16) & 0xff, (keyRnd >>> 24) & 0xff]),
  ]);
  const key = md5Raw(PLAYBACK_V5_SIGN_KEY.subarray(0, 16));
  const encIv = md5Raw(PLAYBACK_V5_SIGN_KEY.subarray(16));
  const encrypted = encryptPlaybackV5(packed, key, encIv, tsU32);
  const prefix = Buffer.concat([le32(5), PLAYBACK_V5_MAGIC]);
  for (let i = 0; i < prefix.length; i++) {
    prefix[i] ^= (tsU32 >>> ((i & 3) * 8)) & 0xff;
  }
  return Buffer.concat([
    prefix,
    Buffer.from([keyRnd & 0xff, (keyRnd >>> 8) & 0xff, 0, 1]),
    encrypted,
  ]).toString('base64');
}

function signPlaybackV5(pairs, nowMillis, bodyBuf = null) {
  const ts = Math.floor(nowMillis / 1000) >>> 0;
  const bodyMD5 = bodyBuf ? md5Raw(bodyBuf) : Buffer.alloc(16, 0);
  const withTicket = pairs.map(([k, v]) => [k, v]);
  let slot = withTicket.findIndex(([k]) => k === '_rticket');
  if (slot < 0) {
    withTicket.push(['_rticket', '']);
    slot = withTicket.length - 1;
  }

  for (let offset = 0; offset < 1024; offset++) {
    withTicket[slot][1] = String(nowMillis + offset);
    const query = encodeQuery(withTicket);
    const medusa = assembleMedusaV5(query, bodyBuf, ts);
    if (!medusa) continue;

    const heliosRandom = crypto.randomBytes(4).readUInt32LE(0);
    const headers = {
      'x-khronos': String(ts),
      'x-helios': playbackV5Helios(ts, heliosRandom),
      'x-medusa': medusa,
    };
    if (bodyBuf) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      headers['x-ss-stub'] = bodyMD5.toString('hex').toUpperCase();
    }
    return { query, headers };
  }
  throw new Error('playback V5 signing branch unavailable');
}

function extractEpisodeIdFromPlaybackReq(req) {
  try {
    if (!req || !req.body || req.body.length === 0) return '';
    const buf = Buffer.from(req.body);
    const isGzip = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
    const text = (isGzip ? zlib.gunzipSync(buf) : buf).toString('utf8');
    const json = JSON.parse(text);
    if (json && json.mixed_video_id_map && Array.isArray(json.mixed_video_id_map['1004'])) {
      return String(json.mixed_video_id_map['1004'][0] || '');
    }
    if (json && json.video_id) {
      return String(json.video_id);
    }
  } catch {
    // Ignore parse errors
  }
  return '';
}

const MAX_TRANSPORT_BODY = 8 << 20;
const SHARED_API_HTTP_AGENT = new http.Agent({ keepAlive: true, maxSockets: 24, maxFreeSockets: 12 });
const SHARED_API_HTTPS_AGENT = new https.Agent({ keepAlive: true, maxSockets: 24, maxFreeSockets: 12 });

function createKeepAliveTransport({ timeoutMs = 25000 } = {}) {
  return (req) =>
    new Promise((resolve, reject) => {
      const url = new URL(req.url);
      const isHttps = url.protocol === 'https:';
      const mod = isHttps ? https : http;
      const agent = isHttps ? SHARED_API_HTTPS_AGENT : SHARED_API_HTTP_AGENT;
      const r = mod.request(
        url,
        { method: req.method || 'GET', headers: req.headers, agent, timeout: timeoutMs },
        (res) => {
          const chunks = [];
          let size = 0;
          res.on('data', (c) => {
            size += c.length;
            if (size > MAX_TRANSPORT_BODY) r.destroy(new Error('response body too large'));
            else chunks.push(c);
          });
          res.on('error', reject);
          res.on('end', () => {
            const headers = {};
            for (const [k, v] of Object.entries(res.headers)) {
              if (k === 'set-cookie' || k === 'cookie' || v === undefined) continue;
              headers[k] = Array.isArray(v) ? v[0] : String(v);
            }
            const cookies = {};
            for (const line of res.headers['set-cookie'] ?? []) {
              const pair = line.split(';', 1)[0];
              const i = pair.indexOf('=');
              if (i > 0) cookies[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
            }
            resolve({ status: res.statusCode, headers, cookies, body: new Uint8Array(Buffer.concat(chunks)) });
          });
        }
      );
      r.on('timeout', () => r.destroy(new Error('request timed out')));
      r.on('error', reject);
      if (req.body && req.body.length > 0) r.write(Buffer.from(req.body));
      r.end();
    });
}

// Once /novel/player/multi_video_model/ returns HTTP 200 with an empty body,
// short-circuit it to 404 for 5 minutes so openhongguo@0.4.1 skips the 300ms retry sleep
// and dead second V5 round-trip and immediately resolves via /novel/player/video_model/v1/.
const V5_EMPTY_COOLDOWN_MS = 5 * 60 * 1000;
let v5DeadUntil = 0;

function createVideoTabFallbackTransport(baseTransport) {
  return async (req) => {
    let outgoingReq = req;
    const reqUrl = req && typeof req.url === 'string' ? req.url : '';
    const isV5MultiVideoModel = reqUrl.includes('/novel/player/multi_video_model/');
    const isLegacyVideoModel = reqUrl.includes('/novel/player/video_model/');

    if (isV5MultiVideoModel && Date.now() < v5DeadUntil) {
      return { status: 404, headers: {}, cookies: {}, body: new Uint8Array(0) };
    }

    // openhongguo@0.4.1's SignPlaybackPOST removes x-medusa on /novel/player/video_model/v1/,
    // but since 2026-11-23 the server answers playback requests without x-medusa with an empty
    // 200 body (upstream PR #25). Re-attach a matching v04.10.03 real-device x-medusa header.
    if (isLegacyVideoModel && req && req.headers && !getHeaderCI(req.headers, 'x-medusa')) {
      const qIdx = reqUrl.indexOf('?');
      const rawQuery = qIdx >= 0 ? reqUrl.slice(qIdx + 1) : '';
      const khronos = Number(getHeaderCI(req.headers, 'x-khronos'));
      if (rawQuery && Number.isFinite(khronos) && khronos > 0) {
        const bodyBuf = req.body && req.body.length > 0 ? Buffer.from(req.body) : null;
        const medusa = assembleMedusaV5(rawQuery, bodyBuf, khronos >>> 0);
        if (medusa) {
          outgoingReq = {
            ...req,
            headers: {
              ...req.headers,
              'x-medusa': medusa,
            },
          };
        }
      }
    }

    const res = await baseTransport(outgoingReq);

    if (isV5MultiVideoModel) {
      if (res && res.status === 200 && (!res.body || res.body.length === 0)) {
        v5DeadUntil = Date.now() + V5_EMPTY_COOLDOWN_MS;
        return { status: 404, headers: {}, cookies: {}, body: new Uint8Array(0) };
      }
      if (res && res.status === 200 && res.body && res.body.length > 0) {
        v5DeadUntil = 0;
      }
      return res;
    }

    // Last-resort video_tab fallback only when /novel/player/video_model/ also returned empty.
    if (
      isLegacyVideoModel &&
      res &&
      res.status === 200 &&
      (!res.body || res.body.length === 0)
    ) {
      const epId = extractEpisodeIdFromPlaybackReq(req);
      if (epId) {
        try {
          const u = new URL(reqUrl);
          const sp = u.searchParams;
          const pairs = [
            ['aid', sp.get('aid') || APP_ID],
            ['app_name', sp.get('app_name') || 'novelread'],
            ['version_code', '74332'],
            ['version_name', '7.4.3.32'],
            ['channel', sp.get('channel') || 'xiaomi_8662_64'],
            ['device_platform', 'android'],
            ['device_type', sp.get('device_type') || '23127PN0CC'],
            ['device_brand', sp.get('device_brand') || 'Xiaomi'],
            ['os_version', sp.get('os_version') || '14'],
            ['update_version_code', '74332'],
            ['iid', sp.get('iid') || ''],
            ['cdid', sp.get('cdid') || ''],
            ['device_id', sp.get('device_id') || ''],
            ['video_id', epId],
            ['video_id_type', '0'],
            ['device_level', '1'],
            ['need_all_video_definition', '1'],
            ['need_mp4_align', '0'],
            ['use_os_player', '0'],
            ['video_platform', '1024'],
            ['source', '0'],
            ['from_video_id', ''],
          ];
          const { query, headers } = signPlaybackV5(pairs, Date.now(), null);
          const tabRes = await baseTransport({
            method: 'GET',
            url: `${u.origin}/reading/bookapi/video_tab/multi_video_model/v1/?${query}`,
            headers: {
              ...headers,
              'User-Agent': VIDEO_TAB_USER_AGENT,
              Accept: 'application/json',
            },
          });

          if (tabRes && tabRes.status === 200 && tabRes.body && tabRes.body.length > 0) {
            const rawBuf = Buffer.from(tabRes.body);
            const isGzip =
              (tabRes.headers && String(tabRes.headers['content-encoding'] || '').toLowerCase() === 'gzip') ||
              (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b);
            const jsonText = (isGzip ? zlib.gunzipSync(rawBuf) : rawBuf).toString('utf8');
            const tabJson = JSON.parse(jsonText);
            if (tabJson && tabJson.data && tabJson.data.video_model_data) {
              tabJson.data = tabJson.data.video_model_data;
              const newHeaders = { ...(tabRes.headers || {}) };
              delete newHeaders['content-encoding'];
              delete newHeaders['Content-Encoding'];
              return {
                status: 200,
                headers: newHeaders,
                cookies: tabRes.cookies || {},
                body: new Uint8Array(Buffer.from(JSON.stringify(tabJson), 'utf8')),
              };
            }
          }
        } catch {
          // Fall through and return original response if fallback fails
        }
      }
    }

    return res;
  };
}

module.exports = {
  assembleMedusaV5,
  f13V5Variant,
  signPlaybackV5,
  createKeepAliveTransport,
  createVideoTabFallbackTransport,
};
