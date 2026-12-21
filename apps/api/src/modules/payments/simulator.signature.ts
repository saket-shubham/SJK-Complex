import { hmacHex, safeEqual } from '../../platform/security/tokens.js';

// How the simulator signs its messages, which is how the widely used providers do it: the
// time of signing and an HMAC-SHA-256 over that time and the exact bytes of the body, in
// one header: `t=<unix seconds>,v1=<64 hex characters>`.
//
// The time is part of what is signed, so a message caught on the way cannot be sent again
// later with a fresh time; and a message older than the tolerance is refused, so one that
// was caught cannot be replayed for long. Within the tolerance a replay is stopped by the
// message's id, which is stored once.

const HEADER = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/;

/** The header value for `body`, signed at `atSeconds`. */
export function signSimulatorBody(key: Buffer, body: string, atSeconds: number): string {
  return `t=${atSeconds},v1=${hmacHex(key, `${atSeconds}.${body}`)}`;
}

/** True when `header` is a signature of `body` made with `key` within the tolerance. */
export function simulatorSignatureIsValid(
  key: Buffer,
  body: string,
  header: string | undefined,
  nowSeconds: number,
  toleranceSeconds: number,
): boolean {
  const match = header === undefined ? null : HEADER.exec(header);
  if (match === null) return false;
  const [, time, mac] = match;
  if (time === undefined || mac === undefined) return false;
  const atSeconds = Number(time);
  if (Math.abs(nowSeconds - atSeconds) > toleranceSeconds) return false;
  return safeEqual(hmacHex(key, `${atSeconds}.${body}`), mac);
}
