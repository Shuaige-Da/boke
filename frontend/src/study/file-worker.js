// 每个 Worker 一次处理一片；主线程只负责调度、进度和目标文件写入。
async function digest(blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function requestPart({ url, body, start, end, size, hash }) {
  const options = body
    ? { method: "PUT", body }
    : { headers: { Range: `bytes=${start}-${end - 1}` } };
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        cache: "no-store",
        signal: AbortSignal.timeout(90000),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw Object.assign(new Error(data.detail || "传输失败 · " + response.status), {
          status: response.status,
        });
      }
      if (body) return;
      if (
        response.status !== 206 ||
        response.headers.get("Content-Range") !== `bytes ${start}-${end - 1}/${size}`
      )
        throw new Error("服务器未返回指定分片");
      const blob = await response.blob();
      if (blob.size !== end - start || (await digest(blob)) !== hash)
        throw new Error("下载分片校验失败");
      return blob;
    } catch (e) {
      if (attempt >= 3 || (e.status < 500 && ![408, 429].includes(e.status))) throw e;
      await new Promise((resolve) => setTimeout(resolve, 600 * 2 ** attempt));
    }
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (!data.url) return self.postMessage({ hash: await digest(data.body) });
    if (data.previous && (await digest(data.previous)) === data.hash)
      return self.postMessage({ skipped: true });
    self.postMessage({ blob: await requestPart(data) });
  } catch (e) {
    self.postMessage({ error: e.message || "传输中断", status: e.status });
  }
};
