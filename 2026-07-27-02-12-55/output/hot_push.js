#!/usr/bin/env node
/**
 * 热点二创素材生成器（零依赖，Node 18+）
 * ------------------------------------------------------------
 * 产出 hot.json，供「成长工作台」->「热点二创」页面与「资讯订阅」共享读取。
 *
 * 用法：
 *   node hot_push.js [输出目录] [可选: 用 | 分隔的今日热点话题]
 *
 * 示例：
 *   node hot_push.js .                              # 用内置池 + 日期轮换
 *   node hot_push.js . "AI高考志愿|Citywalk回潮"    # 用传入的今日真实热点覆盖前 N 个
 *
 * 设计原则：
 *   - 离线即可用（内置高质量二创池，按「一年中的第几天」确定性轮换，保证每天不同且当天稳定）。
 *   - 绝不裸爬平台 HTML；如需当日真实热点，由上层自动化（每日定时）通过 WebSearch / 官方开放平台
 *     拿到话题后，作为命令行参数传入，本脚本负责把它套进统一的小红书/抖音/公众号二创模板。
 *   - 抖音短视频脚本含：序号 / 秒数 / 旁白 / 画面提示词；小红书图文含：标题 / 封面提示词 / 标签 / 正文；
 *     公众号含：标题 / 标签 / 正文。
 */
'use strict';

const fs = require('fs');
const path = require('path');

function todayStr() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function dayOfYear() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  return Math.floor((now - start) / 86400000);
}

/* ============ 内置二创素材池 ============ */
const POOL = [
  {
    topic: 'AI 替你写周报，是解放还是被替代？', heat: '🔥🔥🔥',
    xhs: { title: '当AI开始替我写周报，我反而更焦虑了…', cover: '封面提示词：职场女生对着电脑扶额，屏幕是满屏的AI对话框，暖光、胶片风、大量留白',
      tags: ['#AI职场', '#打工人日记', '#效率工具'],
      body: ['开篇共鸣：我也以为AI写周报是解放，用了两周发现…', '三个让我后怕的瞬间：没有我的语气、没有我的细节、像在替别人汇报', '我的应对：把AI当初稿，绝不交终稿，只补「我」的部分', '结尾互动：你会让AI写周报吗？评论区告诉我'] },
    douyin: { title: 'AI写周报翻车现场😂这3个坑千万别踩', tags: ['#AI', '#职场', '#干货'],
      script: [
        { sec: 0, narration: '你敢信吗？我让AI写周报，结果被领导一眼看穿', visual: '博主对着镜头瞪眼，字幕「翻车现场」' },
        { sec: 3, narration: '第一个坑：没有你自己的语气，全是套话', visual: '手机屏幕展示AI生成的周报，红圈标注「假大空」' },
        { sec: 7, narration: '正确姿势：AI写初稿，你补细节和情绪', visual: '博主在文档上修改，打勾动画' }
      ] },
    gzh: { title: '当周报交给AI：效率与隐忧的平衡术', tags: ['#AI', '#职场成长'],
      body: ['周报的本质是「让上级看见你的思考」，而非流水账。', 'AI 能生成结构，但生成不了你独有的判断与情绪。', '建议用法：AI 起草 → 你补「本周最关键的三个判断」→ 再交给 AI 润色措辞。'] }
  },
  {
    topic: '一个人住，如何把日子过成诗', heat: '🔥🔥',
    xhs: { title: '独居第365天，我把出租屋住成了理想家🏡', cover: '封面提示词：小而美的客厅，暖黄灯、绿植、米色地毯，日系治愈风',
      tags: ['#独居', '#租房改造', '#治愈系'],
      body: ['预算有限也能有质感：灯光 > 家具 > 装饰', '三件让幸福感翻倍的小物', '我的周末独居routine', '结尾：一个人也可以很丰盛'] },
    douyin: { title: '独居女生的治愈周末vlog✨', tags: ['#独居', '#vlog', '#治愈'],
      script: [
        { sec: 0, narration: '不用迁就任何人的周末，是什么样？', visual: '女生伸懒腰拉开窗帘，阳光洒进来' },
        { sec: 4, narration: '一杯手冲，一本书，一下午', visual: '桌面特写：咖啡冒热气、翻开的书' },
        { sec: 9, narration: '把家收拾干净，心也跟着清空', visual: '收纳整理快剪，叠衣服、擦桌子' }
      ] },
    gzh: { title: '独居不是孤独，是给灵魂充电', tags: ['#独居', '#自我成长'],
      body: ['独处能力，是现代人稀缺的复利。', '从「怕一个人」到「享受一个人」，只需三个小习惯。'] }
  },
  {
    topic: '高考/考研后，暑假该不该预习大学内容', heat: '🔥🔥🔥',
    xhs: { title: '准大一必看！暑假做这5件事，开学直接赢在起跑线', cover: '封面提示词：阳光下抱着书的新生，校园林荫道，青春明亮风',
      tags: ['#准大一', '#暑假计划', '#大学干货'],
      body: ['别只躺平：英语和计算机先玩起来', '提前认识同专业学长，信息差=机会', '学一项能写进简历的硬技能', '读完3本「通识」书，打开眼界', '结尾：你最想大学的哪一点？'] },
    douyin: { title: '大一新生别慌！学长掏心窝的5条建议', tags: ['#大学', '#准大一', '#干货'],
      script: [
        { sec: 0, narration: '如果回到大一，我只做对这5件事', visual: '学长坐在操场台阶，字幕「血泪经验」' },
        { sec: 3, narration: '第一，别挂科比拿奖学金更先要紧', visual: '课表特写，红笔圈重点' },
        { sec: 6, narration: '第二，大一开始攒实习，毕业不慌', visual: '电脑投简历界面快剪' }
      ] },
    gzh: { title: '给准大一的一份「不焦虑」暑期指南', tags: ['#大学', '#成长'],
      body: ['大学拼的不是谁更卷，而是谁更早想清楚。', '暑期三件事：养习惯、探兴趣、建人脉。'] }
  },
  {
    topic: '存钱上瘾：年轻人开始「反向消费」', heat: '🔥🔥🔥',
    xhs: { title: '戒掉冲动消费后，我半年存下2万💰', cover: '封面提示词：记账本+咖啡+绿植的极简桌面，ins风',
      tags: ['#存钱', '#极简生活', '#搞钱'],
      body: ['我用了「24小时冷静法」治剁手', '把「想要」和「需要」写两张清单', '工资到账先存后花，雷打不动', '结尾：你今年最想存够多少？'] },
    douyin: { title: '年轻人开始反向消费了？这波我支持！', tags: ['#存钱', '#消费观', '#搞钱'],
      script: [
        { sec: 0, narration: '以前月光的我，现在居然上瘾存钱', visual: '博主晃手机展示存款截图' },
        { sec: 3, narration: '核心就一招：下单前问自己「不用会死吗」', visual: '购物车界面打叉动画' },
        { sec: 7, narration: '省下的不是钱，是未来的选择权', visual: '博主微笑比心' }
      ] },
    gzh: { title: '「反向消费」不是抠门，是清醒', tags: ['#消费观', '#成长'],
      body: ['消费主义的尽头，是重新定义「我需要」。', '三步走：记账 → 断舍离 → 为体验付费。'] }
  },
  {
    topic: 'AI 绘画门槛归零，普通人如何玩出花', heat: '🔥🔥',
    xhs: { title: '零基础也能出片！AI绘画保姆级入门🎨', cover: '封面提示词：梦幻插画风少女与发光星球，赛博朋克粉蓝调',
      tags: ['#AI绘画', '#新手教程', '#审美'],
      body: ['先想清楚风格，再写提示词', '一个万能公式：主体+环境+光线+画风', '收藏这10个风格关键词', '结尾：你最想画什么？评论区点单'] },
    douyin: { title: '别再说不会画画了！AI帮你圆梦', tags: ['#AI绘画', '#教程', '#干货'],
      script: [
        { sec: 0, narration: '手残党也能当插画师？真的', visual: '对比图：草稿 vs AI成图' },
        { sec: 3, narration: '记住公式：主体+场景+光+画风', visual: '公式卡片动画' },
        { sec: 7, narration: '进阶：用参考图控制风格', visual: '上传参考图演示' }
      ] },
    gzh: { title: 'AI 绘画时代，审美才是你的护城河', tags: ['#AI', '#审美'],
      body: ['工具会贬値，品味不会。', '提升审美的三条捷径：看展、临摹、建立灵感库。'] }
  },
  {
    topic: '考研倒计时，如何不崩心态', heat: '🔥🔥🔥',
    xhs: { title: '考研最后100天，我靠这4个习惯稳住了', cover: '封面提示词：书桌台灯下摊开的真题，暖光、安静专注感',
      tags: ['#考研', '#心态', '#上岸'],
      body: ['把大目标拆成「今天能做的小事」', '每天留30分钟运动，脑子才转得动', '允许自己偶尔摆烂半天', '结尾：你报的哪所？一起上岸'] },
    douyin: { title: '考研人别硬抗！心态崩了看这条', tags: ['#考研', '#心态', '#干货'],
      script: [
        { sec: 0, narration: '焦虑不是你不行，是人都这样', visual: '博主托腮，字幕「正常」' },
        { sec: 4, narration: '一招：把「我考不上」换成「我今天做三题」', visual: '便利贴改写动画' },
        { sec: 8, narration: '每周留半天彻底断电，效率更高', visual: '公园散步空镜' }
      ] },
    gzh: { title: '考研后期，拼的是「可持续」', tags: ['#考研', '#成长'],
      body: ['冲刺不是冲刺跑，是匀速马拉松。', '护住睡眠、护住节奏、护住信心。'] }
  },
  {
    topic: 'Citywalk 爆火：用脚步重新认识城市', heat: '🔥🔥',
    xhs: { title: '不出远门也能旅行！我的城市漫步路线🚶', cover: '封面提示词：老城区小巷阳光斑驳，单车与咖啡，胶片文艺风',
      tags: ['#citywalk', '#周末去哪儿', '#生活方式'],
      body: ['选一条有老店铺的街，慢走', '带相机不如带眼睛和好奇心', '顺路钻进一家没去过的书店', '结尾：你城市最宝藏的角落是？'] },
    douyin: { title: '别去人挤人了！Citywalk才是周末顶配', tags: ['#citywalk', '#vlog', '#治愈'],
      script: [
        { sec: 0, narration: '花0元，把熟悉的城市走成风景', visual: '第一视角走路，街景掠过' },
        { sec: 3, narration: '秘诀：随机右转，惊喜最多', visual: '路口右转手势' },
        { sec: 7, narration: '一支冰美式，一下午就值了', visual: '咖啡特写' }
      ] },
    gzh: { title: 'Citywalk：把通勤路走成风景', tags: ['#生活方式', '#城市'],
      body: ['熟悉的地方也有风景，缺的是慢下来的心。', '三步开启你的第一次漫步：定范围、断导航、记三件小事。'] }
  },
  {
    topic: '副业刚需：上班族如何优雅搞钱', heat: '🔥🔥🔥',
    xhs: { title: '下班后3小时，我悄悄搞起了副业💡', cover: '封面提示词：夜晚书桌，笔记本+茶杯，暖灯专注感',
      tags: ['#副业', '#搞钱', '#上班族'],
      body: ['先盘点你已有的技能，别从零开始', '选「低启动成本」的那条路', '固定时段，像上班一样自律', '结尾：你的副业idea是？'] },
    douyin: { title: '打工人的副业，别一上来就踩坑！', tags: ['#副业', '#搞钱', '#避坑'],
      script: [
        { sec: 0, narration: '副业不是多打一份工，是杠杆', visual: '博主比划杠杆手势' },
        { sec: 3, narration: '坑1：先交钱的，99%是割韭菜', visual: '红叉盖在「缴费通知」' },
        { sec: 7, narration: '正路：把主业能力产品化', visual: '技能卡片排列' }
      ] },
    gzh: { title: '副业的正确打开方式：能力产品化', tags: ['#副业', '#成长'],
      body: ['所有可持续的副业，都源于你本就擅长的事。', '三步：列能力 → 找人群 → 做最小交付。'] }
  },
  {
    topic: 'AI 口语陪练，社恐也能开口说', heat: '🔥🔥',
    xhs: { title: '社恐靠AI练口语，30天敢开口了🗣️', cover: '封面提示词：耳机女生对着手机自信开口，背景虚化的城市夜景',
      tags: ['#英语口语', '#AI陪练', '#自学'],
      body: ['每天10分钟，和AI聊今天发生的事', '不怕错，让它纠正并给更好的说法', '积累高频句型，开口就有料', '结尾：你最难开口的是哪句？'] },
    douyin: { title: '别怕口音！AI陪练让我敢说英语', tags: ['#英语', '#口语', '#AI'],
      script: [
        { sec: 0, narration: '以前开口就慌，现在停不下来', visual: '博主戴耳机自信说话' },
        { sec: 3, narration: '关键：把AI当朋友，不纠错到崩溃', visual: '聊天界面绿泡泡' },
        { sec: 7, narration: '每天一个生活话题，越聊越顺', visual: '话题清单快翻' }
      ] },
    gzh: { title: '用 AI 把「哑巴英语」练成「开口就说」', tags: ['#英语', '#学习方法'],
      body: ['口语差的真相不是词汇，是没机会说。', '三步：固定场景 → 每日输出 → 复盘句型。'] }
  },
  {
    topic: '信息爆炸时代，如何做自己的过滤器', heat: '🔥🔥',
    xhs: { title: '每天被推送淹没？我关掉了80%的算法', cover: '封面提示词：手机通知红点爆炸被一只手划掉，极简风',
      tags: ['#信息节食', '#专注', '#自律'],
      body: ['关掉所有非必要推送，世界瞬间安静', '信息源做减法：留3个高质量', '每天固定时段集中看，不随时刷', '结尾：你最想关掉哪个App？'] },
    douyin: { title: '别被算法喂傻了！3招夺回注意力', tags: ['#专注', '#自律', '#干货'],
      script: [
        { sec: 0, narration: '你刷的爽，是它在赚', visual: '图表动画：注意力=金钱' },
        { sec: 3, narration: '招1：通知只留通讯和日程', visual: '设置界面关开关' },
        { sec: 7, narration: '招2：用RSS代替推荐流', visual: 'RSS阅读器展示' }
      ] },
    gzh: { title: '注意力，是这个时代最贵的资产', tags: ['#专注', '#成长'],
      body: ['算法追求停留，你追求成长，天然对立。', '夺回注意力的三个开关：推送、时段、信源。'] }
  }
];

/* 把传入的「今日真实热点」套进通用二创模板（供自动化用 WebSearch 结果调用） */
function templateFromTopic(topic) {
  const t = topic.replace(/^#+|,|，/g, '').trim();
  return {
    topic: t, heat: '🔥🔥🔥',
    xhs: { title: t + '，我有些大实话想说…', cover: '封面提示词：第一视角手持手机自拍，背景干净，自然光，情绪真实',
      tags: ['#热点', '#观点', '#干货'],
      body: ['先抛结论：' + t + '为什么突然火了', '我的真实看法，不站队只讲理', '3个容易被忽略的角度', '结尾互动：你怎么看' + t + '？'] },
    douyin: { title: t + '？一条视频讲清楚🔥', tags: ['#热点', '#解读', '#干货'],
      script: [
        { sec: 0, narration: t + '到底怎么回事？30秒讲透', visual: '博主正对镜头，字幕「一文读懂」' },
        { sec: 3, narration: '关键背景：为什么它会火', visual: '时间线/关键词卡片动画' },
        { sec: 7, narration: '对你的影响 + 我的建议', visual: '博主比心收尾' }
      ] },
    gzh: { title: '关于「' + t + '」，我想说几句真心话', tags: ['#热点', '#观点'],
      body: ['热度之下，先看清事实。', '三个值得独立思考的角度，与你分享。'] }
  };
}

function build(outDir, freshTopics) {
  const dy = dayOfYear();
  let chosen;
  if (freshTopics && freshTopics.length) {
    chosen = freshTopics.slice(0, 4).map(templateFromTopic).concat(
      POOL.filter(p => !freshTopics.some(f => p.topic.indexOf(f.replace(/^#+|,|，/g, '').trim()) >= 0))
    );
  } else {
    // 确定性轮换：每天从池里取6条，起点随天数偏移
    const n = POOL.length;
    const start = dy % n;
    chosen = [];
    for (let i = 0; i < 6; i++) chosen.push(POOL[(start + i) % n]);
  }
  const data = {
    exportedAt: todayStr(),
    source: 'AI 热点二创生成（内置池' + (freshTopics && freshTopics.length ? ' + 实时话题' : '') + '）',
    hotspots: chosen.map((h, i) => Object.assign({ id: 'h' + (dy % 100) + '_' + i }, h))
  };
  const outFile = path.join(outDir, 'hot.json');
  fs.writeFileSync(outFile, JSON.stringify(data, null, 2), 'utf-8');
  console.log('已生成 ' + outFile + '（' + data.hotspots.length + ' 个热点，日期 ' + data.exportedAt + '）');
  return data;
}

function main() {
  const args = process.argv.slice(2);
  const outDir = args[0] && !args[0].includes('|') ? args[0] : (args[0] || '.');
  // 收集所有含 | 的参数作为话题串
  const topicStr = args.filter(a => a.includes('|')).join('|');
  const fresh = topicStr ? topicStr.split('|').map(s => s.trim()).filter(Boolean) : [];
  let dir = outDir;
  if (!fs.existsSync(dir)) { try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {} }
  build(dir, fresh);
}

if (require.main === module) main();
module.exports = { build, POOL, templateFromTopic };
