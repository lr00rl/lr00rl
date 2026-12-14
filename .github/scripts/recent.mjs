// Rewrites the block between the recent markers in README.md with the newest
// pieces from www.roobli.org: essays, notes and posts together, newest first.
// Exits 0 whether or not anything changed; the workflow commits only a real diff.
//   node .github/scripts/recent.mjs README.md
import { readFile, writeFile } from "node:fs/promises"

const SITE = "https://www.roobli.org"
const START = "<!-- recent:start -->"
const END = "<!-- recent:end -->"
const COUNT = 6

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")

const field = (item, name) => {
  const m = item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))
  return m ? decode(m[1]).trim() : ""
}

async function items(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  const xml = await res.text()
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const date = new Date(field(item, "pubDate"))
    let title = field(item, "title").replace(/\s+/g, " ")
    if (title.length > 90) title = title.slice(0, 89).trimEnd() + "…"
    return {
      title: title.replace(/([\\[\]])/g, "\\$1"),
      link: field(item, "link"),
      time: Number.isNaN(date.getTime()) ? 0 : date.getTime(),
      date: Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10),
    }
  })
}

const file = process.argv[2]
if (!file) throw new Error("usage: recent.mjs <README path>")
const lists = await Promise.all([items(`${SITE}/index.xml`), items(`${SITE}/posts/index.xml`)])
const seen = new Set()
const newest = lists
  .flat()
  .filter((it) => it.link && !seen.has(it.link) && seen.add(it.link))
  .sort((a, b) => b.time - a.time)
  .slice(0, COUNT)
const block = [START, ...newest.map((it) => `- \`${it.date}\` [${it.title}](${it.link})`), END].join("\n")

const readme = await readFile(file, "utf8")
const from = readme.indexOf(START)
const to = readme.indexOf(END)
if (from < 0 || to < from) throw new Error(`${file}: recent markers missing`)
const next = readme.slice(0, from) + block + readme.slice(to + END.length)
if (next !== readme) await writeFile(file, next)
console.log(next === readme ? "unchanged" : "updated")
