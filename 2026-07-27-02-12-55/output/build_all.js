#!/usr/bin/env node
/**
 * build_all.js — 成长工作台「一键生成全部素材」
 * ---------------------------------------------------------------
 * 串联三个生成器，全部写入本目录（output/），供 CloudStudio 托管，
 * 网页运行时通过 fetch('./xxx.json') 联网拉取：
 *   - hot_push.js   → hot.json      （热点二创，三平台脚本）
 *   - daily_push.js → daily.json    （每日推送：AI / 爆款视频 / 英语）
 *   - feed_fetcher.js → feed.json   （资讯订阅：RSS 聚合）
 *
 * 用法： node build_all.js
 * 部署： 每日自动化调用本脚本后重新部署即可完成「每日素材更新」。
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const node = process.execPath;
const log = (m) => console.log('[build_all] ' + m);

try {
  log('生成 hot.json（热点二创）…');
  execFileSync(node, [path.join(dir, 'hot_push.js'), dir], { stdio: 'inherit' });

  log('生成 daily.json（每日推送）…');
  execFileSync(node, [path.join(dir, 'daily_push.js'), dir], { stdio: 'inherit' });

  log('抓取 RSS → feed.json（资讯订阅）…');
  const feedOut = execFileSync(
    node,
    [path.join(dir, 'feed_fetcher.js')],
    { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'inherit'] }
  );
  fs.writeFileSync(path.join(dir, 'feed.json'), feedOut, 'utf-8');
  log('已写入 feed.json（' + feedOut.length + ' 字节）');

  log('全部素材生成完成 ✅');
} catch (e) {
  console.error('[build_all] 生成失败：', e.message);
  process.exit(1);
}
