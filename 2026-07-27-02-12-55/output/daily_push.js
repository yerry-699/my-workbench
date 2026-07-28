#!/usr/bin/env node
/**
 * 成长工作台 · 每日推送生成器（daily_push）
 *
 * 作用：生成 daily.json / daily_feed_<日期>.json，供工作台「今日推送」自动拉取。
 * 内容覆盖三大类（按 category 自动归入对应菜单）：
 *   - ai      → AI 知识学习
 *   - video   → 爆款视频
 *   - english → 英语提升（word=单词库 / phrase=短句库，scene 标注 口语/雅思/高情商/句子）
 *
 * 抓取策略（合法、不裸爬 HTML）：
 *   - AI 新闻：优先尝试公开 RSS（带超时），失败则回退到内置高质量备选池（按日期轮换）。
 *   - 爆款视频 / 英语：社区公开方法论，内置结构化池（按日期轮换），保证每日有不同内容。
 *
 * 用法（Node 18+，零依赖）：
 *   node daily_push.js              # 生成到脚本同目录
 *   node daily_push.js /path/out    # 指定输出目录
 *
 * 接 LLM 主动推荐：把 buildRecommendations 换成调用你的 LLM API 即可，其余不变。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2] || __dirname;
const today = new Date();
const ymd = today.toISOString().slice(0, 10);
const dayIndex = Math.floor((Date.now() - Date.UTC(2026,0,1)) / 86400000); // 用于每日轮换

/* ---------- 工具 ---------- */
function pick(pool, n) {
  // 按 dayIndex 从池中取 n 条，循环偏移，保证每日不同且稳定
  const out = [];
  const len = pool.length;
  for (let i = 0; i < n && len; i++) out.push(pool[(dayIndex + i) % len]);
  return out;
}
function normTitle(s){ return stripCDATA(s).replace(/\s+/g,' ').trim().slice(0, 120); }
function stripCDATA(s){ return String(s).replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '').trim(); }

/* ---------- AI 新闻：尝试 RSS，失败回退 ---------- */
const AI_RSS = [
  'https://hnrss.org/search?q=artificial%20intelligence&sort=relevance',
  'https://hnrss.org/search?q=LLM&sort=relevance',
  'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
  'https://feeds.arstechnica.com/arstechnica/index',
  'https://www.36kr.com/feed'
];
const AI_FALLBACK = [
  {title:'多模态模型开始统一图文音视频理解', content:'新一代模型把文本、图像、音频、视频放进同一表示空间，一次输入即可跨模态推理， agent 类应用受益明显。', tagList:['AI','多模态']},
  {title:'小模型在端侧跑起来的成本继续下探', content:'量化 + 蒸馏让 7B 级别模型可在手机/笔记本本地推理，隐私友好、延迟低，适合个人知识工作台。', tagList:['AI','端侧','效率']},
  {title:'RAG 仍是落地最快的企业 AI 路径', content:'检索增强生成把私有资料接进大模型，避免幻觉，配合本地向量库即可零上传使用。', tagList:['AI','RAG','学习方法']},
  {title:'Agent 编排从「单步」走向「多工具循环」', content:'模型自己决定调用搜索、代码、日历等工具并复盘，任务完成率显著提升，但需要更好的兜底与日志。', tagList:['AI','Agent','自动化']},
  {title:'AI 辅助写作正在改变内容生产节奏', content:'从选题到提纲到润色，AI 把创作前期压缩数倍，但「人的判断」仍决定最终质量。', tagList:['AI','写作','爆款视频']},
  {title:'开源权重生态继续扩张', content:'更多高质量开源模型放出权重，个人可在本地微调垂直领域助手，数据不出本机。', tagList:['AI','开源','隐私']}
];

async function fetchAI() {
  for (const url of AI_RSS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': 'Mozilla/5.0' } });
      clearTimeout(t);
      if (!res.ok) continue;
      const xml = await res.text();
      const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
      const out = [];
      for (const it of items.slice(0, 12)) {
        const title = (it.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
        const link = (it.match(/<link>([\s\S]*?)<\/link>/) || [])[1];
        const desc = (it.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '';
        if (!title) continue;
        const text = stripCDATA(desc).replace(/<[^>]+>/g, ' ').replace(/Article URL:.*$/s, '').replace(/\s+/g, ' ').trim().slice(0, 160);
        out.push({ title: normTitle(title), content: text, source: new URL(url).hostname, sourceUrl: (link||'').trim(), tagList: ['AI'] });
        if (out.length >= 5) break;
      }
      if (out.length) return out;
    } catch (e) { /* try next */ }
  }
  return pick(AI_FALLBACK, 5);
}

/* ---------- 爆款视频：结构化方法论池 ---------- */
const VIDEO_POOL = [
  {title:'3 秒钩子 + 反转：爆款开头模板', content:'开场直接给结果或冲突，第 3 秒反转制造好奇，完播率明显更高。脚本示例：我以为…结果…', topic:'开头结构', tagList:['爆款视频','脚本']},
  {title:'「清单体」为什么容易涨', content:'Top 5 / 3 个误区 这类结构信息密度高、收藏率高，适合知识类账号。', topic:'选题结构', tagList:['爆款视频','涨粉']},
  {title:'情绪价值 > 信息价值', content:'观众记住的是感受。先共情再给方法，评论区互动率提升。', topic:'情绪设计', tagList:['爆款视频','共情']},
  {title:'评论区埋钩子引导互动', content:'结尾抛一个二选一的问题，或「你遇到过吗」，把完播转成评论。', topic:'互动设计', tagList:['爆款视频','互动']},
  {title:'封面三要素：大字 + 人脸 + 反差', content:'封面决定点击。一句话利益点 + 真实表情 + 预期反差，CTR 更高。', topic:'封面', tagList:['爆款视频','封面']},
  {title:'系列化让粉丝追更', content:'把大主题拆成连续小集，置顶引导关注，沉淀固定读者。', topic:'栏目化', tagList:['爆款视频','栏目']}
];
function buildVideos() {
  return pick(VIDEO_POOL, 3).map(v => ({
    category: 'video', title: v.title, content: v.content, topic: v.topic,
    tagList: v.tagList, source: '视频灵感', sourceUrl: '', capturedAt: ymd
  }));
}

/* ---------- 英语提升：单词 + 短句（口语/雅思/高情商/句子） ---------- */
const WORD_POOL = [
  {word:'resilient', meaning:'有韧性的；能从挫折中恢复的', scene:'雅思写作'},
  {word:'nuance', meaning:'细微差别；言外之意', scene:'口语·精准表达'},
  {word:'procrastinate', meaning:'拖延', scene:'自我管理'},
  {word:'empathize', meaning:'共情；设身处地理解', scene:'高情商沟通'},
  {word:'bieren', meaning:'（应为）bolster：支撑；加强', scene:'雅思写作'},
  {word:'articulate', meaning:'清晰表达（的）', scene:'口语·演讲'},
  {word:'mindful', meaning:'正念的；留心的', scene:'心理·减少内耗'},
  {word:'versatile', meaning:'多才多艺的；多用途的', scene:'雅思口语'}
];
const PHRASE_POOL = [
  {en:'Could you walk me through that?', zh:'你能带我过一遍那个过程吗？', scene:'口语·高情商提问'},
  {en:'I see where you’re coming from.', zh:'我明白你的出发点了。', scene:'高情商·共情'},
  {en:'To put it another way, …', zh:'换句话说，……', scene:'雅思·换述'},
  {en:'That’s a fair point, but…', zh:'这点有道理，不过……', scene:'高情商·委婉反驳'},
  {en:'Let me circle back to that.', zh:'我稍后回到这个点。', scene:'口语·控场'},
  {en:'I really appreciate you taking the time.', zh:'非常感谢你抽时间。', scene:'高情商·致谢'},
  {en:'How does that sound to you?', zh:'你觉得这样如何？', scene:'口语·确认'},
  {en:'In my view, the key is…', zh:'在我看来，关键在于……', scene:'雅思·观点'}
];
function buildEnglish() {
  const words = pick(WORD_POOL, 5).map(w => ({
    category: 'english', enType: 'word', word: w.word, meaning: w.meaning, scene: w.scene,
    tagList: ['单词', '英语'], source: '每日单词', capturedAt: ymd
  }));
  const phrases = pick(PHRASE_POOL, 4).map(p => {
    const type = /高情商/.test(p.scene) ? '高情商' : /雅思/.test(p.scene) ? '雅思' : '口语';
    return {
      category: 'english', enType: 'phrase', en: p.en, zh: p.zh, scene: p.scene,
      tagList: [type, '英语'], source: '每日句子', capturedAt: ymd
    };
  });
  return words.concat(phrases);
}

/* ---------- 推荐（规则版，可换 LLM） ---------- */
function buildRecommendations(ai, video, english) {
  const topEn = english.find(e => e.enType === 'word');
  return [{
    title: '今日为你推荐',
    reason: '结合你关注的 AI 与英语学习，今天优先这些方向',
    items: [
      { title: ai[0] ? ai[0].title : 'AI 前沿', sourceUrl: ai[0] ? ai[0].sourceUrl : '', why: 'AI 知识延续' },
      { title: video[0] ? video[0].title : '爆款结构', sourceUrl: '', why: '爆款视频延续' },
      { title: topEn ? ('背熟单词：' + topEn.word) : '每日单词', sourceUrl: '', why: '英语提升' }
    ]
  }];
}

/* ---------- 主流程 ---------- */
(async () => {
  const ai = await fetchAI();
  const video = buildVideos();
  const english = buildEnglish();
  const recommendations = buildRecommendations(ai, video, english);

  const aiItems = ai.map(a => ({
    category: 'ai', title: a.title, content: a.content, tagList: a.tagList || ['AI'],
    source: a.source || 'AI Daily', sourceUrl: a.sourceUrl || '', capturedAt: ymd
  }));
  const items = aiItems.concat(video, english);

  const payload = {
    exportedAt: ymd,
    source: 'daily-push（RSS / 官方API / 授权数据源；绝不裸爬 HTML）',
    items,
    recommendations
  };

  const dailyPath = path.join(OUT, 'daily.json');
  const datedPath = path.join(OUT, 'daily_feed_' + ymd + '.json');
  fs.writeFileSync(dailyPath, JSON.stringify(payload, null, 2), 'utf-8');
  fs.writeFileSync(datedPath, JSON.stringify(payload, null, 2), 'utf-8');
  console.log('[daily_push] 已生成：');
  console.log('  ' + dailyPath + '  (AI ' + aiItems.length + ' · 视频 ' + video.length + ' · 英语 ' + english.length + ')');
  console.log('  ' + datedPath);
})().catch(e => { console.error('[daily_push] 失败：', e); process.exit(1); });
