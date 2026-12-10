// Preloaded into the test server. Fixes "now" so tests mean the same thing every day,
// and points Apple's push address at the stand-in started by the notifications test.
const start = Date.now();
const fixed = Date.parse(process.env.TEST_NOW);
const Real = Date;
global.Date = class extends Real {
  constructor(...a) {
    super(...(a.length ? a : [fixed + Real.now() - start]));
  }
  static now() {
    return fixed + Real.now() - start;
  }
};
// Next.js wraps Date and copies only its own properties, so the inherited ones are set directly.
global.Date.parse = Real.parse;
global.Date.UTC = Real.UTC;

const https = process.getBuiltinModule("node:https");
const request = https.request;
https.request = (o, ...rest) => {
  const host = typeof o === "object" ? (o.hostname ?? o.host ?? "") : "";
  if (host.endsWith("push.apple.com")) o = { ...o, hostname: "127.0.0.1", host: "127.0.0.1", port: 5655, rejectUnauthorized: false };
  return request.call(https, o, ...rest);
};
