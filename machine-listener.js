const { createServer } = require("http");

/** Enough for the readable part of a punch or heartbeat; photos after it are never kept. */
const KEEP_BYTES = 16 * 1024;
const MAX_BYTES = 5 * 1024 * 1024;
const READ_KINDS = ["receive_cmd", "realtime_glog"];

const header = (req, name) => {
  const value = req.headers[name];
  return typeof value === "string" ? value.trim() : "";
};

/** A message is a 4-byte length, that much JSON, then any photos. Null when it isn't that. */
function readMessage(body) {
  if (body.length < 4) return null;
  const end = 4 + body.readUInt32LE(0);
  if (end > body.length) return null;
  try {
    return JSON.parse(body.toString("utf8", 4, end).replace(/\0+$/, ""));
  } catch {
    return null;
  }
}

/**
 * Where the office attendance machine sends its punches (its "WAN" mode). It
 * speaks plain HTTP to "/" on a port of its own and can't do HTTPS, so it can't
 * come in through nginx like everything else. `handle` decides on each message
 * and returns the code to answer with; the machine keeps sending a punch until
 * that is "OK", so anything going wrong here has to answer "ERROR".
 *
 * It also sends the staff's names, face photos and fingerprint data. Those
 * are thrown away as they arrive.
 */
function createMachineListener(handle) {
  const server = createServer((req, res) => {
    const kind = header(req, "request_code");
    const deviceId = header(req, "dev_id");
    if (req.method !== "POST" || !/^[a-z_]{1,40}$/.test(kind) || !/^[A-Za-z0-9]{1,32}$/.test(deviceId)) {
      res.writeHead(404, { Connection: "close" }).end();
      return;
    }

    const read = READ_KINDS.includes(kind);
    const chunks = [];
    let kept = 0;
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BYTES) {
        req.destroy();
        return;
      }
      if (!read || kept >= KEEP_BYTES) return;
      const part = chunk.subarray(0, KEEP_BYTES - kept);
      kept += part.length;
      chunks.push(part);
    });
    req.on("error", () => {});
    req.on("end", async () => {
      let code = "ERROR";
      try {
        code = await handle({
          kind,
          deviceId,
          ip: (req.socket.remoteAddress ?? "").replace(/^::ffff:/, ""),
          data: read ? readMessage(Buffer.concat(chunks)) : null,
        });
      } catch (e) {
        console.error("Attendance machine message failed:", e instanceof Error ? e.message : e);
      }
      const transId = header(req, "trans_id");
      res.writeHead(200, {
        response_code: code,
        ...(/^\w{1,64}$/.test(transId) && { trans_id: transId }),
        "Content-Type": "application/octet-stream",
        "Content-Length": 0,
        Connection: "close",
      });
      res.end();
    });
  });
  server.maxConnections = 50;
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  return server;
}

module.exports = { createMachineListener };
