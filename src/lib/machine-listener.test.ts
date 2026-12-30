import { afterEach, describe, expect, it, vi } from "vitest";
import { connect, type AddressInfo } from "net";
import type { Server } from "http";
import { createMachineListener } from "../../machine-listener";

let server: Server;
afterEach(() => new Promise((done) => server.close(done)));

/** The bytes the real machine (firmware ALDS37_B10TM1TW01ENR v112) puts on the wire. */
function message(kind: string, json: object, binary = Buffer.alloc(0)) {
  const text = Buffer.from(JSON.stringify(json) + "\n\0");
  const length = Buffer.alloc(4);
  length.writeUInt32LE(text.length);
  const body = Buffer.concat([length, text, binary]);
  const head = [
    "POST / HTTP/1.0",
    "Accept: image/gif, */*",
    "Content-Type: application/octet-stream",
    "Connection: close",
    `request_code: ${kind}`,
    "Content-Type: application/octet-stream",
    `Content-Length: ${body.length}`,
    "trans_id: RTLogSendAction",
    "dev_id: 1600001632FFFFFF",
    "blk_no: 0",
    `blk_len: ${body.length}`,
    "HOST: 192.168.29.222:8055",
  ].join("\r\n");
  return Buffer.concat([Buffer.from(`${head}\r\n\r\n`), body]);
}

async function send(handle: Parameters<typeof createMachineListener>[0], bytes: Buffer): Promise<string> {
  server = createMachineListener(handle);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return new Promise((resolve, reject) => {
    let reply = "";
    const socket = connect((server.address() as AddressInfo).port, "127.0.0.1", () => socket.write(bytes));
    socket.on("data", (d) => (reply += d));
    socket.on("close", () => resolve(reply));
    socket.on("error", reject);
  });
}

describe("createMachineListener", () => {
  const punch = { io_mode: 285212681, io_time: "20261230160920", log_image: null, user_id: "7", verify_mode: 268435456 };

  it("passes on a punch and answers with the code", async () => {
    const handle = vi.fn(async () => "OK" as const);
    const reply = await send(handle, message("realtime_glog", punch));
    expect(handle).toHaveBeenCalledWith({ kind: "realtime_glog", deviceId: "1600001632FFFFFF", ip: "127.0.0.1", data: punch });
    expect(reply).toMatch(/^HTTP\/1\.1 200 OK\r\n/);
    expect(reply).toContain("response_code: OK\r\n");
    expect(reply).toContain("trans_id: RTLogSendAction\r\n");
  });

  it("reads a punch that has a photo after it", async () => {
    const handle = vi.fn(async () => "OK" as const);
    await send(handle, message("realtime_glog", punch, Buffer.alloc(200_000, 0xff)));
    expect(handle).toHaveBeenCalledWith(expect.objectContaining({ data: punch }));
  });

  it("never passes on a person's photo or fingerprint", async () => {
    const handle = vi.fn(async () => "OK" as const);
    const reply = await send(handle, message("realtime_enroll_data", { user_id: "1", user_name: "Someone" }, Buffer.alloc(47_000, 1)));
    expect(handle).toHaveBeenCalledWith(expect.objectContaining({ kind: "realtime_enroll_data", data: null }));
    expect(reply).toContain("response_code: OK\r\n");
  });

  it("answers ERROR when the punch couldn't be stored, so the machine sends it again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reply = await send(async () => Promise.reject(new Error("database down")), message("realtime_glog", punch));
    expect(reply).toContain("response_code: ERROR\r\n");
  });

  it("ignores anything that isn't the machine", async () => {
    const handle = vi.fn(async () => "OK" as const);
    const reply = await send(handle, Buffer.from("GET / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"));
    expect(reply).toMatch(/^HTTP\/1\.1 404/);
    expect(handle).not.toHaveBeenCalled();
  });
});
