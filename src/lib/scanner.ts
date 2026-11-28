import { createConnection } from "node:net";

// ClamAV INSTREAM uses a big-endian length before each chunk and zero at EOF.
export async function scanUpload(bytes: Buffer, host: string) {
  await new Promise<void>((resolve, reject) => {
    const socket = createConnection({ host, port: 3310 });
    let response = "";
    const finish = (error?: Error) => {
      socket.destroy();
      error ? reject(error) : resolve();
    };
    socket.setTimeout(30000, () => finish(new Error("Upload scan timed out")));
    socket.once("error", () => finish(new Error("Upload scanner unavailable")));
    socket.once("connect", () => {
      socket.write("zINSTREAM\0");
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write(size);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
    });
    socket.on("data", (chunk: Buffer) => {
      response += chunk.toString();
      if (response.includes("\0") || response.length > 1024)
        finish(
          response === "stream: OK\0"
            ? undefined
            : new Error("Upload did not pass scanning"),
        );
    });
    socket.once("close", () => reject(new Error("Upload scanner closed")));
  });
}
