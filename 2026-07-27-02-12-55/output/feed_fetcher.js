#!/usr/bin/env node
/**
 * feed_fetcher.js — 成长工作台「资讯订阅」fetcher 样例
 * ---------------------------------------------------------------
 * 作用：按 RSS / 官方开放 API / 授权数据源定时拉取内容，
 *       导出工作台「资讯订阅」页可直接导入的 JSON。
 * 用法：node feed_fetcher.js > feed_export.json
 * 部署：用 WorkBuddy 定时自动化 / 一台有网的小服务每天跑一次即可。
 *
 * 零依赖（Node 18+，使用内置 fetch）。抖音/小红书/B站 请走其
 * 开放平台或创作者 API（需授权 token），不要裸爬 HTML。
 */
const FEEDS = [
  { name: '少数派',   url: 'https://sspai.com/feed',                          tags: ['效率', '工具', '学习方法'] },
  { name: '阮一峰周刊', url: 'https://www.ruanyifeng.com/blog/atom.xml',       tags: ['科技', '编程'] },
  // 想加更多源，直接往这里加；博客基本都有 /feed 或 /atom.xml
];
const INTERESTS = ['AI', '英语', '学习方法', '减少内耗', '爆款视频', '效率'];
const MAX_PER_FEED = 8;

function decode(s) {
  return (s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}
function stripHtml(s) { return (s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }
function matchTags(text, seed) {
  const t = (text || '').toLowerCase();
  const out = [];
  (seed || []).forEach(x => { if (t.includes(x.toLowerCase())) out.push(x); });
  INTERESTS.forEach(x => { if (t.includes(x.toLowerCase()) && !out.includes(x)) out.push(x); });
  return out;
}
async function fetchFeed(f) {
  try {
    const res = await fetch(f.url, { headers: { 'User-Agent': 'Mozilla/5.0 feed-fetcher' } });
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
    const out = [];
    for (const m of items.slice(0, MAX_PER_FEED)) {
      const block = m[1];
      const g = (re) => { const x = block.match(re); return x ? decode(x[1]) : ''; };
      const title = g(/<title>([\s\S]*?)<\/title>/);
      const link = g(/<link>([\s\S]*?)<\/link>/) || g(/<guid>([\s\S]*?)<\/guid>/);
      const desc = stripHtml(g(/<description>([\s\S]*?)<\/description>/));
      if (!title) continue;
      out.push({
        title, content: desc.slice(0, 300),
        tagList: matchTags(title + ' ' + desc, f.tags),
        source: f.name, sourceUrl: link,
        capturedAt: new Date().toISOString().slice(0, 10)
      });
    }
    return out;
  } catch (e) {
    console.error('fetch failed:', f.name, e.message);
    return [];
  }
}
// 主动推荐：按兴趣标签命中数排序（规则版）。
// 想用 LLM 排序：把这一段换成「调用你的 LLM API，传入 INTERESTS + allItems，
// 让它返回 {title, reason, items:[{title, sourceUrl, why}]}」即可，其余不变。
function buildRecommendations(allItems) {
  const scored = allItems.map(it => ({ ...it, score: (it.tagList || []).filter(t => INTERESTS.includes(t)).length }));
  const top = scored.filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
  if (!top.length) return [];
  return [{
    title: '今日为你推荐',
    reason: '按你的兴趣标签（' + INTERESTS.join('/') + '）从订阅源中自动筛选',
    items: top.map(it => ({ title: it.title, sourceUrl: it.sourceUrl, why: '标签：' + (it.tagList || []).join('/') }))
  }];
}
(async () => {
  const all = [];
  for (const f of FEEDS) { const its = await fetchFeed(f); all.push(...its); }
  const exportObj = {
    exportedAt: new Date().toISOString().slice(0, 10),
    source: 'RSS 聚合（feed_fetcher.js）',
    items: all,
    recommendations: buildRecommendations(all)
  };
  console.log(JSON.stringify(exportObj, null, 2));
})();
