// Same-origin requests. The browser keeps the HttpOnly cookie out of JavaScript.
async function api(path, method = "GET", body) {
  const res = await fetch("/api" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    const e = new Error(
      Array.isArray(data.detail)
        ? data.detail.map((x) => x.loc.at(-1) + " · " + x.msg).join(" / ")
        : data.detail || "请求失败",
    );
    e.status = res.status;
    throw e;
  }
  return data;
}
const articles = Vue.reactive([]);
async function loadLibrary() {
  const data = await api("/posts");
  // Retain the reader's tuple layout. The last field is the durable SQLite id.
  articles.splice(0, articles.length, ...data.map((p) => [p.title, p.category, p.day, p.body, p.id, p]));
}
