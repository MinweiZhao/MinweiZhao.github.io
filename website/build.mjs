import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const source = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(source);
const temporary = path.join(source, ".build");
const academic = path.join(root, "assets", "academic");
const output = path.join(root, "_site");
const checkOnly = false;
await rm(temporary, { recursive: true, force: true });
await mkdir(temporary, { recursive: true });
await mkdir(academic, { recursive: true });

const common = {
  absWorkingDir: source,
  bundle: true,
  preserveSymlinks: true,
  jsx: "automatic",
  alias: { "next/image": path.join(source, "static-image.tsx") },
  logLevel: "warning",
};
await build({
  ...common, entryPoints: ["server.tsx"], platform: "node", format: "esm",
  outfile: path.join(temporary, "server.mjs"),
  external: ["react", "react/*"],
});
const client = await build({
  ...common, entryPoints: ["client.tsx"], platform: "browser", format: "esm",
  target: ["es2022"], minify: true, entryNames: "app-[hash]",
  outdir: path.join(temporary, "client"), metafile: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
const clientFile = Object.entries(client.metafile.outputs)
  .find(([, info]) => info.entryPoint?.endsWith("client.tsx"))?.[0];
assert.ok(clientFile, "Client entry was built");
const clientPath = path.resolve(source, clientFile);
const clientName = path.basename(clientPath);
const { Page, recentNews } = await import(pathToFileURL(path.join(temporary, "server.mjs")).href);
const markup = renderToString(createElement(Page));
const css = await readFile(path.join(source, "site.css"), "utf8");
const cssName = `site-${createHash("sha256").update(css).digest("hex").slice(0, 10)}.css`;
const title = "Minwei Zhao | GeoAI and Urban Computing | HKUST(GZ)";
const description = "Minwei Zhao, PhD candidate at HKUST(GZ) and member of Urban Morphology Studio. Research in GeoAI, urban computing, computer vision, and graph learning.";
const profile = {
  "@context": "https://schema.org",
  "@type": "ProfilePage",
  "@id": "https://minweizhao.github.io/#profile",
  url: "https://minweizhao.github.io/",
  name: title,
  description,
  mainEntity: {
    "@type": "Person",
    "@id": "https://minweizhao.github.io/#minwei-zhao",
    name: "Minwei Zhao",
    url: "https://minweizhao.github.io/",
    image: "https://minweizhao.github.io/assets/academic/minwei-scholar-avatar.png",
    jobTitle: "PhD Candidate",
    description,
    affiliation: [
      {
        "@type": "CollegeOrUniversity",
        name: "The Hong Kong University of Science and Technology (Guangzhou)",
      },
      { "@type": "Organization", name: "Urban Morphology Studio" },
    ],
    alumniOf: [
      { "@type": "CollegeOrUniversity", name: "University College London" },
      { "@type": "CollegeOrUniversity", name: "Nanjing University of Posts and Telecommunications" },
    ],
    sameAs: [
      "https://scholar.google.com/citations?user=iph-0OcAAAAJ",
      "https://www.researchgate.net/profile/Minwei-Zhao",
      "https://www.linkedin.com/in/minwei-zhao-14075332b",
      "https://github.com/MinweiZhao",
    ],
  },
};
const structuredData = JSON.stringify(profile).replace(/</g, "\\u003c");
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="author" content="Minwei Zhao">
<link rel="canonical" href="https://minweizhao.github.io/">
<link rel="icon" type="image/svg+xml" href="/assets/academic/favicon.svg">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="https://minweizhao.github.io/">
<meta property="og:image" content="https://minweizhao.github.io/assets/academic/minwei-scholar-avatar.png">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">${structuredData}</script>
<link rel="stylesheet" href="/assets/academic/${cssName}">
</head>
<body>
<div id="academic-site">${markup}</div>
<script type="module" src="/assets/academic/${clientName}"></script>
</body>
</html>
`;
assert.ok(recentNews.length >= 1 && recentNews.length <= 25, "News contains one to twenty-five entries");
assert.equal((html.match(/class="news-item"/g) ?? []).length, Math.min(5, recentNews.length));
const publicationCount = (html.match(/class="publication-row"/g) ?? []).length;
const peerCount = (html.match(/class="peer-card"/g) ?? []).length;
assert.ok(publicationCount > 0 && peerCount > 0, "Academic records are present");
assert.ok(!/OUTSIDE THE LAB|hero-photo-number|oai-authenticated|Sign in with ChatGPT/.test(html));
assert.ok(!/href="\/(blog|studio)/.test(html));

const imagePaths = new Set([
  ...Array.from(html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g), (m) => m[1]),
  ...recentNews.flatMap((item) => {
    assert.ok(item.images.length, `${item.id} has an image`);
    return item.images.map((image) => `/assets/academic${image.src}`);
  }),
  "/assets/academic/favicon.svg",
]);
for (const url of imagePaths) {
  assert.ok(url.startsWith("/assets/academic/") && !url.includes(".."), `Local image: ${url}`);
  const file = await readFile(path.join(root, url.slice(1)));
  assert.ok(file.length > 0, `Image exists: ${url}`);
}

const generated = new Map([
  ["index.html", html],
  [`assets/academic/${clientName}`, await readFile(clientPath)],
  [`assets/academic/${cssName}`, css],
  [".nojekyll", ""],
  ["robots.txt", "User-agent: *\nAllow: /\nSitemap: https://minweizhao.github.io/sitemap.xml\n"],
  ["sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://minweizhao.github.io/</loc></url></urlset>\n'],
]);
for (const [name, content] of generated) {
  const filename = path.join(root, name);
  if (checkOnly) {
    const existing = await readFile(filename);
    assert.ok(existing.equals(Buffer.from(content)), `Generated file is current: ${name}`);
  } else {
    await mkdir(path.dirname(filename), { recursive: true });
    await writeFile(filename, content);
  }
}
if (!checkOnly) {
  const keep = new Set([clientName, cssName]);
  for (const name of await readdir(academic)) {
    if (/^(app-[A-Z0-9]+\.js|site-[a-f0-9]+\.css)$/.test(name) && !keep.has(name))
      await rm(path.join(academic, name));
  }
}
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const name of generated.keys()) {
  await mkdir(path.dirname(path.join(output, name)), { recursive: true });
  await cp(path.join(root, name), path.join(output, name));
}
for (const url of imagePaths) {
  const name = url.slice(1);
  await mkdir(path.dirname(path.join(output, name)), { recursive: true });
  await cp(path.join(root, name), path.join(output, name));
}
console.log(`${checkOnly ? "Verified" : "Built"} public academic website: ${publicationCount} publications, ${peerCount} peers, ${recentNews.length} news records, ${imagePaths.size} image assets.`);


assert.equal((html.match(/赵民炜/g) ?? []).length, 1, "The name is visible only once");
assert.match(html, /Minwei Zhao \(<span lang="zh-Hans">赵民炜<\/span>\), a PhD candidate/);

function readCommittedFile(filename) {
  return execFileSync("git", ["show", "HEAD:" + filename], { cwd: root, encoding: "utf8" });
}

function getClientScript(markup) {
  return markup.match(/src="\/(assets\/academic\/app-[A-Z0-9]+\.js)"/)[1];
}

function checksum(value) {
  return createHash("sha256").update(value).digest("hex");
}

function describeChange(originalPath, filename, before, after) {
  let start = 0;
  const sharedLength = Math.min(before.length, after.length);
  while (start < sharedLength && before[start] === after[start]) start += 1;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  return {
    originalPath,
    filename,
    start,
    oldEnd,
    replacement: after.slice(start, newEnd),
    originalSha256: checksum(before),
    sha256: checksum(after),
  };
}

const originalHtml = readCommittedFile("index.html");
const buildChanges = [
  ["index.html", "index.html"],
  [getClientScript(originalHtml), getClientScript(html)],
];
const buildDeltas = await Promise.all(
  buildChanges.map(async ([original, filename]) => {
    const before = readCommittedFile(original);
    const after = await readFile(path.join(root, filename), "utf8");
    return describeChange(original, filename, before, after);
  }),
);
const encodedDeltas = gzipSync(Buffer.from(JSON.stringify(buildDeltas))).toString("base64");
for (const chunk of encodedDeltas.match(/.{1,900}/g)) {
  console.log("PAGES_BUILD_OUTPUT " + chunk);
}
