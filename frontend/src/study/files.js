const filePath = "/admin/files";
const fileState = () => ({
  fileHost: ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)
    ? "本地预览 · " + location.host
    : location.host,
  storageInfo: null,
  fileSyncError: false,
  fileLimit: 500,
  fileJob: null,
  fileQueue: [],
  fileQuery: "",
  resumeTarget: null,
  parallelSave: !!(window.showSaveFilePicker && window.crypto.subtle),
});

// 固定数量的线程按完成顺序领取下一片，避免把大文件整份载入内存。
async function runParts(job, indices, prepare, receive) {
  const signal = job.controller.signal;
  signal.throwIfAborted();
  let next = 0;
  async function channel() {
    let worker;
    try {
      worker = new Worker(fileWorkerURL);
      while (next < indices.length) {
        signal.throwIfAborted();
        const i = indices[next++];
        const result = await new Promise((resolve, reject) => {
          const stop = () => reject(signal.reason);
          signal.addEventListener("abort", stop, { once: true });
          worker.onerror = () => reject(Error("无法启动传输线程，请刷新重试"));
          worker.onmessage = ({ data }) => {
            signal.removeEventListener("abort", stop);
            if (data.error) reject(Object.assign(Error(data.error), { status: data.status }));
            else resolve(data);
          };
          worker.postMessage(prepare(i));
        });
        await receive(i, result);
        job.done++;
      }
    } catch (error) {
      job.controller.abort(error);
      throw error;
    } finally {
      worker?.terminate();
    }
  }
  await Promise.allSettled(Array.from({ length: Math.min(4, indices.length) }, channel));
  signal.throwIfAborted();
}

async function sendFile(job, chunkSize) {
  const { file, controller } = job;
  const all = Array.from({ length: job.total }, (_, i) => i);
  const slice = (i) => file.slice(i * chunkSize, (i + 1) * chunkSize);
  const hashes = [];
  job.phase = "校验文件";
  await runParts(
    job,
    all,
    (i) => ({ body: slice(i) }),
    (i, data) => {
      hashes[i] = data.hash;
    },
  );
  if (job.target) {
    const expected = await api(filePath + "/" + job.target.id + "/hashes");
    if (expected.some((h, i) => hashes[i] !== h)) throw Error("文件内容不同，请选择最初上传的原件");
  }
  controller.signal.throwIfAborted();
  const info = await api(filePath, "POST", { name: file.name, size: file.size, hashes });
  const saved = new Set(info.saved);
  job.id = info.id;
  job.phase = "上传中";
  job.done = saved.size;
  const remaining = all.filter((i) => !saved.has(i));
  await runParts(
    job,
    remaining,
    (i) => ({
      url: `/api${filePath}/parts/${info.id}/${i}`,
      body: slice(i),
    }),
    () => {},
  );
  return !remaining.length && info.existing ? "文件已存在，已跳过重复上传" : "上传完成";
}

async function saveFile(job, chunkSize) {
  const base = filePath + "/" + job.id;
  const hashes = await api(base + "/hashes");
  const previous = await job.handle.getFile();
  job.controller.signal.throwIfAborted();
  const stream = await job.handle.createWritable({ keepExistingData: true, mode: "exclusive" });
  let matched = 0;
  try {
    job.phase = "下载中";
    await runParts(
      job,
      hashes.map((_, i) => i),
      (i) => {
        const start = i * chunkSize,
          end = Math.min(job.size, start + chunkSize);
        return {
          // 区分各片的 URL，避免浏览器串行处理同一缓存键上的 Range 请求。
          url: "/api" + base + "/download?part=" + i,
          start,
          end,
          size: job.size,
          hash: hashes[i],
          previous: previous.size >= end ? previous.slice(start, end) : null,
        };
      },
      async (i, result) => {
        if (result.skipped) matched++;
        else await stream.write({ type: "write", position: i * chunkSize, data: result.blob });
      },
    );
    await stream.truncate(job.size);
  } catch (error) {
    // 新文件或已验证的续传文件可保存进度。不要用残片覆盖无关旧文件。
    if (!previous.size || matched) await stream.close();
    else await stream.abort();
    throw error;
  }
  await stream.close();
  return "下载完成";
}

const fileDesk = {
  watch: {
    filePanelOpen(open) {
      clearInterval(this._scanTimer);
      if (open) {
        this._scanTimer = setInterval(this.syncFiles, 5000);
        document.addEventListener("visibilitychange", this.syncFiles);
      } else {
        document.removeEventListener("visibilitychange", this.syncFiles);
      }
    },
  },
  beforeUnmount() {
    clearInterval(this._scanTimer);
    document.removeEventListener("visibilitychange", this.syncFiles);
  },
  computed: {
    filePanelOpen() {
      return this.signed && this.stage === "admin" && this.deskVisible && this.locker === "files";
    },
    fileRows() {
      const query = this.fileQuery.trim().toLowerCase();
      return (this.storageInfo?.files || []).filter((x) =>
        (x.relative || x.name).toLowerCase().includes(query),
      );
    },
    fileTypes() {
      return this.storageInfo?.extensions.map((ext) => "." + ext).join(",");
    },
  },
  methods: {
    async copyServerPath(path) {
      try {
        await navigator.clipboard.writeText(path);
        this.studyAlert = "已复制服务器路径";
      } catch {
        this.studyAlert = "浏览器未允许复制，请选中服务器路径手动复制";
      }
    },
    fileBytes(n) {
      if (n < 1024) return n + " B";
      const k = Math.min(3, Math.floor(Math.log2(n) / 10));
      return Number((n / 1024 ** k).toFixed(2)) + " " + ["B", "KB", "MB", "GB"][k];
    },
    async syncFiles() {
      if (!this.filePanelOpen || document.hidden || this.busy || this._scanning) return;
      this._scanning = true;
      try {
        await this.loadFiles();
      } catch (error) {
        if (error.status === 401) this.studyError(error);
        else this.fileSyncError = true;
      } finally {
        this._scanning = false;
      }
    },
    async loadFiles() {
      const request = (this._listRequest = Symbol());
      const info = await api(filePath);
      if (!this.signed || this._listRequest !== request) return;
      this.fileSyncError = false;
      if (!this.storageInfo || this.fileLimit === this.storageInfo.limit)
        this.fileLimit = info.limit;
      this.storageInfo = info;
    },
    setFileLimit() {
      this.runTask(async () => {
        const { limit } = await api(filePath + "/limit", "PUT", { mb: this.fileLimit });
        this.storageInfo.limit = limit;
        this.studyAlert = "单个文件上限已保存为 " + limit + " MB";
      });
    },
    pickFiles(target = null) {
      this.resumeTarget = target;
      const input = this.$refs.fileInput;
      input.multiple = !target;
      input.value = "";
      input.click();
    },
    queueFiles(list, target = null) {
      if (this.fileJob || !list.length) return;
      const info = this.storageInfo;
      if (!window.crypto.subtle) return (this.studyAlert = "请通过 HTTPS 或本机地址打开书房");
      for (const file of list) {
        if (file.size > info.limit * 1048576)
          return (this.studyAlert =
            file.name + " 超过 " + info.limit + " MB 上限，请调整上限或重新选择");
        if (!info.extensions.includes(file.name.split(".").pop().toLowerCase()))
          return (this.studyAlert = file.name + " 的格式暂不支持，请先压缩为 ZIP");
        if (target && (target.name !== file.name || target.size !== file.size))
          return (this.studyAlert = "请选择原文件 " + target.name);
      }
      this.fileQueue = Array.from(list, (file) => ({
        file,
        target,
        name: file.name,
        size: file.size,
        total: Math.ceil(file.size / info.chunkSize),
      }));
      this.fileQuery = "";
      this.startFile(this.fileQueue.shift());
    },
    async chooseDownload(item) {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: item.name });
        if (this.signed && !this.fileJob)
          this.startFile({
            handle: Vue.markRaw(handle),
            name: item.name,
            id: item.id,
            size: item.size,
            total: item.parts,
          });
      } catch (error) {
        if (error.name !== "AbortError") this.studyAlert = "无法选择保存位置，请使用普通下载";
      }
    },
    async startFile(task) {
      this.studyAlert = "";
      this.fileJob = {
        ...task,
        running: true,
        done: 0,
        phase: "准备中",
        controller: new AbortController(),
      };
      const job = this.fileJob;
      let message;
      try {
        const action = job.file ? sendFile : saveFile;
        message = await action(job, this.storageInfo.chunkSize);
      } catch (error) {
        if (this.fileJob !== job) return;
        job.phase = error.name === "AbortError" ? "已暂停" : "传输中断";
        if (error.name !== "AbortError") this.studyError(error);
      }
      if (this.fileJob !== job) return;
      try {
        await this.loadFiles();
      } catch (error) {
        this.studyError(error);
      }
      if (this.fileJob !== job) return;
      job.running = false;
      if (message) {
        this.fileJob = null;
        if (this.fileQueue.length) return this.startFile(this.fileQueue.shift());
        if (this.locker === "files") this.studyAlert = message + " · " + job.name;
      }
    },
    pauseFile() {
      this.fileJob?.controller.abort();
    },
    dismissFile() {
      this.fileJob = null;
      this.fileQueue = [];
      this.studyAlert = "已退出传输，已保存的分片可继续使用";
    },
    deleteFile(item) {
      if (!confirm("将从服务器永久删除「" + (item.relative || item.name) + "」？此操作无法撤销。"))
        return;
      this.runTask(async () => {
        await api(filePath + "/" + item.id, "DELETE");
        await this.loadFiles();
        this.studyAlert = "已删除 · " + item.name;
      });
    },
  },
};
