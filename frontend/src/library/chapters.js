const labels = [
  "全部",
  "技术分享",
  "生活记录",
  "随笔杂谈",
  "小说连载",
  "归档",
  "项目",
  "影像",
  "学习文档",
  "文章",
];
function parseStory(raw) {
  return raw
    .trim()
    .split(/\n\n+/)
    .map((part) => {
      const [first, ...lines] = part.split("\n");
      if (first === "::js") return { kind: "code", text: lines.join("\n") };
      if (first.startsWith("::image "))
        return { kind: "image", image: first.slice(8), text: lines.join("") };
      return {
        kind: "text",
        head: first.startsWith("## ") ? first.slice(3) : "",
        text: first.startsWith("## ") ? lines.join("\n") : part,
      };
    });
}
