#!/usr/bin/env node
/**
 * 腾讯朱雀 AI 文本检测自动化脚本（网页版，复用本机 Chrome 持久化登录态）
 *
 * 用法：
 *   1. 首次登录（打开可见浏览器窗口，手动扫码/登录腾讯账号，保存登录态到 ~/.zhuque-chrome-profile）：
 *      node scripts/zhuque-detect.js --login
 *
 *   2. 检测 Markdown 或纯文本文件（推荐加 --headed，遇腾讯安全验证可手动点过）：
 *      node scripts/zhuque-detect.js /path/to/draft.md --headed
 *      node scripts/zhuque-detect.js /path/to/draft.md --headed --threshold 0.7 --out report.json
 *
 *   3. 后台无头检测（若触发人机校验会自动中止并提示改用 --headed）：
 *      node scripts/zhuque-detect.js /path/to/draft.md
 *
 * 安全说明：
 *   - 绝不绕过登录或人机验证码；遇到登录过期或验证码弹窗会立即停止或等待人工完成验证。
 *   - ~/.zhuque-chrome-profile 保存个人登录会话（权限 700），请勿提交到仓库或分享给他人。
 */

const fs = require("fs");
const os = require("os");
const path = require("path");

const ZHUQUE_URL = "https://matrix.tencent.com/ai-detect/";
const DEFAULT_PROFILE_DIR = path.join(os.homedir(), ".zhuque-chrome-profile");

function detectDefaultChromePath() {
  const candidates = [];
  if (process.platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
    );
  } else if (process.platform === "win32") {
    const programFiles = process.env.PROGRAMFILES || "C:\\Program Files";
    const programFilesX86 = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    const localAppData = process.env.LOCALAPPDATA || "";
    candidates.push(
      path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
      localAppData ? path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe") : "",
      path.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe")
    );
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
      "/usr/bin/microsoft-edge"
    );
  }

  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      return p;
    }
  }
  return candidates[0] || "";
}

function loadPlaywright() {
  const candidates = [
    "playwright-core",
    "playwright",
    path.join(__dirname, "..", "node_modules", "playwright-core"),
    path.join(__dirname, "node_modules", "playwright-core"),
  ];
  for (const mod of candidates) {
    try {
      return require(mod);
    } catch (_) {
      // try next
    }
  }
  throw new Error(
    "未找到 playwright-core。请先在 Skill 根目录执行 `npm install` 安装依赖。"
  );
}

function parseArgs(argv) {
  const opts = {
    file: null,
    text: null,
    login: false,
    headed: false,
    keepCode: false,
    requireLogin: false,
    threshold: 0.7,
    timeoutMs: 45000,
    profileDir: process.env.ZHUQUE_CHROME_PROFILE_DIR || DEFAULT_PROFILE_DIR,
    chromePath: process.env.ZHUQUE_CHROME_PATH || detectDefaultChromePath(),
    outFile: null,
    dryRunClean: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--login") {
      opts.login = true;
      opts.headed = true;
    } else if (a === "--headed") {
      opts.headed = true;
    } else if (a === "--headless") {
      opts.headed = false;
    } else if (a === "--keep-code") {
      opts.keepCode = true;
    } else if (a === "--require-login") {
      opts.requireLogin = true;
    } else if (a === "--dry-run-clean") {
      opts.dryRunClean = true;
    } else if (a === "--threshold" && argv[i + 1]) {
      opts.threshold = parseFloat(argv[++i]);
    } else if (a.startsWith("--threshold=")) {
      opts.threshold = parseFloat(a.split("=")[1]);
    } else if (a === "--timeout" && argv[i + 1]) {
      opts.timeoutMs = parseInt(argv[++i], 10);
    } else if (a.startsWith("--timeout=")) {
      opts.timeoutMs = parseInt(a.split("=")[1], 10);
    } else if (a === "--profile" && argv[i + 1]) {
      opts.profileDir = argv[++i];
    } else if (a.startsWith("--profile=")) {
      opts.profileDir = a.split("=")[1];
    } else if (a === "--chrome" && argv[i + 1]) {
      opts.chromePath = argv[++i];
    } else if (a.startsWith("--chrome=")) {
      opts.chromePath = a.split("=")[1];
    } else if (a === "--out" && argv[i + 1]) {
      opts.outFile = argv[++i];
    } else if (a.startsWith("--out=")) {
      opts.outFile = a.split("=")[1];
    } else if (a === "--text" && argv[i + 1]) {
      opts.text = argv[++i];
    } else if (a === "-h" || a === "--help") {
      printUsage();
      process.exit(0);
    } else if (!a.startsWith("--") && !opts.file) {
      opts.file = a;
    }
  }
  return opts;
}

function printUsage() {
  console.log(`用法:
  node scripts/zhuque-detect.js --login                      # 首次登录腾讯朱雀并保存会话
  node scripts/zhuque-detect.js <article.md> [选项]          # 检测文章 AI 特征

选项:
  --threshold <0.0-1.0>   高危片段阈值，默认 0.7
  --headed                以可见 Chrome 窗口运行（推荐，遇安全验证可手动处理）
  --headless              以无头模式运行（默认）
  --require-login         要求必须处于已登录状态（使用每日 20 次免费额度）
  --keep-code             保留 Markdown 代码块（默认跳过围栏代码块以免误判）
  --out <report.json>     将结构化 JSON 报告写入指定文件
  --profile <dir>         自定义 Chrome Profile 目录（默认 ~/.zhuque-chrome-profile）
  --chrome <path>         自定义 Chrome / Chromium 可执行文件路径（也可设 ZHUQUE_CHROME_PATH）
  --timeout <ms>          等待检测结果超时时间（默认 45000）
  --dry-run-clean         仅测试 Markdown 清洗并打印字数，不打开浏览器
`);
}

function stripMarkdown(raw, { keepCode = false } = {}) {
  let s = raw.replace(/\r\n/g, "\n");
  // 移除 YAML frontmatter
  s = s.replace(/^---\n[\s\S]*?\n---\n*/m, "");
  // 移除 HTML 注释
  s = s.replace(/<!--[\s\S]*?-->/g, "");
  // 处理围栏代码块
  if (!keepCode) {
    s = s.replace(/```[\s\S]*?```/g, "\n");
    s = s.replace(/~~~[\s\S]*?~~~/g, "\n");
  } else {
    s = s.replace(/^```.*$/gm, "").replace(/^~~~.*$/gm, "");
  }
  // 移除图片语法 ![alt](url) 与 Obsidian ![[file]]
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, "");
  s = s.replace(/!\[\[[^\]]*\]\]/g, "");
  // 链接 [text](url) -> text
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  // 去掉简单 HTML 标签（保留内部文字）
  s = s.replace(/<\/?[a-zA-Z][^>]*>/g, "");
  // 去掉分割线
  s = s.replace(/^\s*([-*_]){3,}\s*$/gm, "");
  // 去掉标题井号、引用符号、列表符号
  s = s.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  s = s.replace(/^\s{0,3}>\s?/gm, "");
  s = s.replace(/^\s*[-*+]\s+/gm, "");
  // 去掉加粗、斜体、删除线、行内代码标记
  s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
  s = s.replace(/__([^_]+)__/g, "$1");
  s = s.replace(/~~([^~]+)~~/g, "$1");
  s = s.replace(/`([^`]+)`/g, "$1");
  // 折叠多余空行
  s = s.replace(/\n{3,}/g, "\n\n").trim();
  return s;
}

function ensureProfileDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  // 清理意外残留的 SingletonLock（避免上次异常退出后无法启动）
  for (const lockName of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) {
    const p = path.join(dir, lockName);
    if (fs.existsSync(p)) {
      try {
        fs.unlinkSync(p);
      } catch (_) {}
    }
  }
}

function extractDetectPayload(obj) {
  if (!obj || typeof obj !== "object") return null;

  // 直接命中（兼容 snake_case / camelCase）
  const segs = obj.segment_labels || obj.segmentLabels || obj.segments;
  if (
    Array.isArray(segs) &&
    segs.length > 0 &&
    (typeof obj.confidence === "number" ||
      obj.labels_ratio ||
      obj.labelsRatio ||
      typeof obj.score === "number" ||
      typeof segs[0].conf === "number" ||
      typeof segs[0].score === "number")
  ) {
    return {
      confidence:
        typeof obj.confidence === "number"
          ? obj.confidence
          : typeof obj.score === "number"
            ? obj.score
            : null,
      labels_ratio: obj.labels_ratio || obj.labelsRatio || null,
      segment_labels: segs,
    };
  }

  // 递归搜索嵌套字符串或子对象
  const candidates = [
    obj.data,
    obj.result,
    obj.text_result,
    obj.textResult,
    obj.a,
    obj.Response,
    obj.body,
  ];
  for (const c of candidates) {
    if (!c) continue;
    if (typeof c === "string" && /segment_labels|segmentLabels|labels_ratio|"conf"/i.test(c)) {
      try {
        const parsed = JSON.parse(c);
        const found = extractDetectPayload(parsed);
        if (found) return found;
      } catch (_) {}
    } else if (typeof c === "object") {
      const found = extractDetectPayload(c);
      if (found) return found;
    }
  }
  return null;
}

function labelCodeToName(code) {
  if (code === 0 || code === "0") return "人工特征";
  if (code === 1 || code === "1") return "AI特征";
  if (code === 2 || code === "2") return "疑似AI";
  return `未知(${code})`;
}

async function getLoginStatus(page) {
  return await page.evaluate(() => {
    const el = document.querySelector(".login-section .user-name");
    const name = el ? (el.innerText || "").trim() : "";
    const loggedIn = Boolean(name && name !== "登录");
    const btn = document.querySelector("button.submit-btn");
    const btnText = btn ? (btn.innerText || "").trim() : "";
    const m = btnText.match(/剩余\s*(\d+)\s*次/);
    const remainingQuota = m ? parseInt(m[1], 10) : null;
    return { loggedIn, userName: loggedIn ? name : null, btnText, remainingQuota };
  });
}

async function hasHumanChallenge(page) {
  return await page.evaluate(() => {
    const isTrulyVisibleInViewport = (el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return false;
      if (
        rect.bottom <= 0 ||
        rect.right <= 0 ||
        rect.top >= window.innerHeight ||
        rect.left >= window.innerWidth
      ) {
        return false;
      }
      let cur = el;
      while (cur && cur !== document.body) {
        const s = window.getComputedStyle(cur);
        if (
          s.display === "none" ||
          s.visibility === "hidden" ||
          parseFloat(s.opacity || "1") <= 0.01
        ) {
          return false;
        }
        cur = cur.parentElement;
      }
      return true;
    };

    const iframes = [...document.querySelectorAll("iframe")];
    const hasCaptchaIframe = iframes.some((f) => {
      const src = (f.getAttribute("src") || "").toLowerCase();
      const id = (f.id || "").toLowerCase();
      return (
        (src.includes("captcha") || src.includes("tcaptcha") || id.includes("tcaptcha")) &&
        isTrulyVisibleInViewport(f)
      );
    });
    const loginDialog = document.querySelector(".login-dialog");
    const loginDialogVisible = Boolean(loginDialog && isTrulyVisibleInViewport(loginDialog));
    const bodyText = document.body.innerText || "";
    const hasVerifyPrompt = /拖动下方滑块|完成拼图|人机验证|安全验证/.test(bodyText);
    return { hasCaptchaIframe, loginDialogVisible, hasVerifyPrompt };
  });
}

async function getToastMessage(page) {
  return await page.evaluate(() => {
    const msgs = [...document.querySelectorAll(".el-message__content, .el-notification__content")]
      .filter((el) => el.offsetParent !== null)
      .map((el) => (el.innerText || "").trim())
      .filter(Boolean);
    return msgs.join(" | ");
  });
}

async function parseDomFallback(page) {
  return await page.evaluate(() => {
    const segNodes = [...document.querySelectorAll(".txt-segment-box > span")];
    const segments = segNodes
      .map((el, idx) => {
        const cls = el.className || "";
        let label = 0;
        if (cls.includes("danger")) label = 1;
        else if (cls.includes("warning")) label = 2;
        return {
          order: idx + 1,
          label,
          conf: null,
          text: (el.innerText || "").trim(),
        };
      })
      .filter((s) => s.text.length > 0);
    const rightEl = document.querySelector(".card-right .rst");
    const summaryText = rightEl ? (rightEl.innerText || "").trim() : "";
    return { segments, summaryText };
  });
}

function outputAndExit(result, outFile, exitCode = 0) {
  if (outFile) {
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(result, null, 2), "utf8");
  }
  console.log("__ZHUQUE_RESULT__" + JSON.stringify(result));
  if (result.ok) {
    console.error("\n=== 腾讯朱雀检测摘要 ===");
    console.error(
      `登录状态: ${result.logged_in ? `已登录 (${result.user_name})` : "游客模式"} | 剩余次数: ${result.remaining_quota ?? "未知"}`
    );
    console.error(
      `全文 AIGC 值: ${result.overall_confidence ?? "未知"} | 最高片段: ${result.max_segment_conf ?? "未知"} | 阈值(${result.threshold}): ${result.passed ? "通过" : "存在高危段"}`
    );
    if (result.labels_ratio) {
      console.error(
        `占比分布: 人工 ${(result.labels_ratio.human * 100).toFixed(1)}% | 疑似AI ${(result.labels_ratio.suspected * 100).toFixed(1)}% | AI特征 ${(result.labels_ratio.ai * 100).toFixed(1)}%`
      );
    }
    console.error(`高危片段数 (>= ${result.threshold}): ${result.high_risk_segments.length}`);
    for (const seg of result.high_risk_segments) {
      const preview = seg.text.replace(/\s+/g, " ").slice(0, 60);
      console.error(
        `  - [片段#${seg.order} | ${seg.label_name} | conf=${seg.conf}] ${preview}${seg.text.length > 60 ? "..." : ""}`
      );
    }
  } else {
    console.error(`[朱雀检测未完成] ${result.error_code}: ${result.message}`);
  }
  process.exit(exitCode);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (!opts.login && !opts.file && !opts.text) {
    printUsage();
    process.exit(1);
  }

  let cleanText = "";
  if (!opts.login) {
    const raw = opts.text != null ? opts.text : fs.readFileSync(opts.file, "utf8");
    cleanText = stripMarkdown(raw, { keepCode: opts.keepCode });
    if (opts.dryRunClean) {
      console.log(
        JSON.stringify(
          {
            ok: true,
            dry_run: true,
            source: opts.file || "<inline>",
            char_count: cleanText.length,
            preview_head: cleanText.slice(0, 120),
            preview_tail: cleanText.slice(-120),
          },
          null,
          2
        )
      );
      process.exit(0);
    }
    if (cleanText.length < 100) {
      outputAndExit(
        {
          ok: false,
          error_code: "text_too_short",
          message: `清洗后正文仅 ${cleanText.length} 字，过短无法进行有效朱雀检测（建议至少 350 字以上）。`,
          char_count: cleanText.length,
        },
        opts.outFile,
        2
      );
    }
  }

  const { chromium } = loadPlaywright();
  ensureProfileDir(opts.profileDir);

  if (!opts.chromePath || !fs.existsSync(opts.chromePath)) {
    outputAndExit(
      {
        ok: false,
        error_code: "chrome_not_found",
        message: `未找到 Chrome / Chromium 浏览器：${opts.chromePath || "(未检测到)"}（可通过 --chrome 或环境变量 ZHUQUE_CHROME_PATH 指定）`,
      },
      opts.outFile,
      2
    );
  }

  const context = await chromium.launchPersistentContext(opts.profileDir, {
    executablePath: opts.chromePath,
    headless: !opts.headed,
    viewport: { width: 1440, height: 900 },
    args: ["--disable-blink-features=AutomationControlled"],
  });

  const page = context.pages()[0] || (await context.newPage());

  try {
    // 登录模式
    if (opts.login) {
      console.error("正在打开腾讯朱雀页面，请在 Chrome 窗口中手动完成腾讯账号登录...");
      await page.goto(ZHUQUE_URL, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForTimeout(1500);
      let status = await getLoginStatus(page);
      if (!status.loggedIn) {
        const loginBtn = page.locator(".login-section .user-name").first();
        if (await loginBtn.count()) {
          await loginBtn.click().catch(() => {});
        }
        const deadline = Date.now() + 180000;
        while (Date.now() < deadline) {
          await page.waitForTimeout(1500);
          status = await getLoginStatus(page);
          if (status.loggedIn) break;
        }
      }
      await context.close();
      if (status.loggedIn) {
        outputAndExit(
          {
            ok: true,
            mode: "login",
            logged_in: true,
            user_name: status.userName,
            remaining_quota: status.remainingQuota,
            profile_dir: opts.profileDir,
          },
          opts.outFile,
          0
        );
      } else {
        outputAndExit(
          {
            ok: false,
            error_code: "login_timeout",
            message: "等待登录超时（180 秒），请重新运行 --login 并在弹出窗口完成登录。",
          },
          opts.outFile,
          2
        );
      }
      return;
    }

    // 检测模式：监听后端响应，精准捕获包含分段置信度的检测结果
    let capturedPayload = null;
    let detectStarted = false;
    const debugPostResponses = [];

    page.on("response", async (res) => {
      if (!detectStarted || capturedPayload) return;
      const url = res.url();
      if (url.includes("aigc_text_demos")) return;
      if (/\.(js|css|png|jpg|jpeg|webp|svg|woff2?|ico|map)(\?|$)/i.test(url)) return;
      try {
        const reqMethod = res.request().method();
        const txt = await res.text();
        if (!txt) return;
        if (reqMethod === "POST" && url.includes("tencent.com")) {
          debugPostResponses.push({ url, status: res.status(), sample: txt.slice(0, 500) });
        }
        if (txt.trim().startsWith("{") || txt.trim().startsWith("[")) {
          const json = JSON.parse(txt);
          const payload = extractDetectPayload(json);
          if (payload) {
            capturedPayload = payload;
          }
        }
      } catch (_) {}
    });

    await page.goto(ZHUQUE_URL, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(1500);

    const beforeStatus = await getLoginStatus(page);

    if (opts.requireLogin && !beforeStatus.loggedIn) {
      await context.close();
      outputAndExit(
        {
          ok: false,
          error_code: "needs_login",
          message:
            "当前未登录腾讯朱雀账号。请先运行 `node scripts/zhuque-detect.js --login` 手动登录后再测（每天 20 次免费额度）。",
        },
        opts.outFile,
        2
      );
    }

    if (beforeStatus.remainingQuota === 0) {
      await context.close();
      outputAndExit(
        {
          ok: false,
          error_code: beforeStatus.loggedIn ? "quota_exhausted" : "needs_login",
          message: beforeStatus.loggedIn
            ? "今日朱雀检测免费额度已用完（20 次）。"
            : "游客模式今日额度已用完。请运行 `node scripts/zhuque-detect.js --login` 登录腾讯账号获取每天 20 次免费额度。",
          logged_in: beforeStatus.loggedIn,
          remaining_quota: 0,
        },
        opts.outFile,
        2
      );
    }

    // 1. 点击「清空」切换出文本输入框
    const clearBtn = page.locator("button.clear-btn").first();
    if (await clearBtn.isVisible().catch(() => false)) {
      await clearBtn.click();
      await page.waitForTimeout(500);
    }

    // 2. 填入清洗后的正文
    const textarea = page.locator("textarea.el-textarea__inner").first();
    await textarea.waitFor({ state: "visible", timeout: 10000 });
    await textarea.fill(cleanText);
    await page.waitForTimeout(300);

    // 3. 点击「立即检测」
    const submitBtn = page.locator("button.submit-btn").first();
    await submitBtn.waitFor({ state: "visible", timeout: 10000 });

    detectStarted = true;
    await submitBtn.click();

    // 4. 等待结果（或检测验证码/登录拦截/报错）
    const waitMs = opts.headed ? Math.max(opts.timeoutMs, 120000) : opts.timeoutMs;
    const deadline = Date.now() + waitMs;
    let toastErr = "";
    let promptedHuman = false;
    while (Date.now() < deadline) {
      if (capturedPayload) break;

      const challenge = await hasHumanChallenge(page);
      if (challenge.loginDialogVisible) {
        if (opts.headed) {
          if (!promptedHuman) {
            console.error(
              "[需要人工操作] 朱雀弹出登录窗口，请在 Chrome 窗口中手动完成登录，脚本将等待检测结果..."
            );
            promptedHuman = true;
          }
          await page.waitForTimeout(1000);
          continue;
        }
        await context.close();
        outputAndExit(
          {
            ok: false,
            error_code: "needs_login",
            message:
              "朱雀页面弹出登录要求，请先运行 `node scripts/zhuque-detect.js --login` 手动登录腾讯账号。",
          },
          opts.outFile,
          2
        );
      }
      if (challenge.hasCaptchaIframe || challenge.hasVerifyPrompt) {
        if (opts.headed) {
          if (!promptedHuman) {
            console.error(
              "[需要人工操作] 检测到腾讯安全验证，请在弹出的 Chrome 窗口中手动完成验证，完成后脚本将自动读取结果..."
            );
            promptedHuman = true;
          }
          await page.waitForTimeout(1000);
          continue;
        }
        await context.close();
        outputAndExit(
          {
            ok: false,
            error_code: "needs_human_verification",
            message:
              "检测到腾讯朱雀弹出安全验证/验证码。请改用 `--headed` 模式在可见 Chrome 窗口中由你手动完成验证，脚本会自动接续读取结果（本脚本绝不自动绕过验证码）。",
          },
          opts.outFile,
          2
        );
      }

      const toast = await getToastMessage(page);
      if (toast && /字数|上限|不足|频繁|次数|失败|登录|错误/.test(toast)) {
        toastErr = toast;
        break;
      }

      // 兜底：若页面已经渲染出 .txt-segment-box，多等 1.5s 看网络监听是否到位
      const segReady = await page.locator(".txt-segment-box > span").count().catch(() => 0);
      if (segReady > 0) {
        await page.waitForTimeout(1500);
        break;
      }

      await page.waitForTimeout(500);
    }

    const afterStatus = await getLoginStatus(page);

    if (toastErr && !capturedPayload) {
      await context.close();
      outputAndExit(
        {
          ok: false,
          error_code: "page_error",
          message: `朱雀页面提示：${toastErr}`,
          char_count: cleanText.length,
        },
        opts.outFile,
        2
      );
    }

    if (capturedPayload) {
      const rawSegs = Array.isArray(capturedPayload.segment_labels)
        ? capturedPayload.segment_labels
        : [];
      const segments = rawSegs.map((s, idx) => ({
        order: s.order ?? idx + 1,
        label: s.label,
        label_name: labelCodeToName(s.label),
        conf: typeof s.conf === "number" ? Number(s.conf.toFixed(4)) : null,
        char_len: (s.text || "").length,
        text: s.text || "",
      }));

      const confs = segments.map((s) => s.conf).filter((v) => typeof v === "number");
      const maxSegConf = confs.length ? Math.max(...confs) : capturedPayload.confidence ?? null;
      const highRisk = segments
        .filter((s) => (typeof s.conf === "number" ? s.conf >= opts.threshold : s.label === 1))
        .sort((a, b) => (b.conf ?? 0) - (a.conf ?? 0));

      const lr = capturedPayload.labels_ratio || {};
      const result = {
        ok: true,
        source: opts.file || "<inline>",
        char_count: cleanText.length,
        logged_in: afterStatus.loggedIn,
        user_name: afterStatus.userName,
        remaining_quota: afterStatus.remainingQuota,
        api_captured: true,
        overall_confidence:
          typeof capturedPayload.confidence === "number"
            ? Number(capturedPayload.confidence.toFixed(4))
            : null,
        max_segment_conf: maxSegConf != null ? Number(maxSegConf.toFixed(4)) : null,
        threshold: opts.threshold,
        passed: maxSegConf != null ? maxSegConf < opts.threshold : highRisk.length === 0,
        labels_ratio: {
          human: Number(lr["0"] ?? 0),
          ai: Number(lr["1"] ?? 0),
          suspected: Number(lr["2"] ?? 0),
        },
        high_risk_segments: highRisk,
        segments,
      };
      await context.close();
      outputAndExit(result, opts.outFile, 0);
    }

    // 兜底 DOM 解析
    const domFallback = await parseDomFallback(page);
    await context.close();
    if (domFallback.segments.length > 0) {
      const segments = domFallback.segments.map((s) => ({
        order: s.order,
        label: s.label,
        label_name: labelCodeToName(s.label),
        conf: null,
        char_len: s.text.length,
        text: s.text,
      }));
      const highRisk = segments.filter((s) => s.label === 1 || s.label === 2);
      outputAndExit(
        {
          ok: true,
          source: opts.file || "<inline>",
          char_count: cleanText.length,
          logged_in: afterStatus.loggedIn,
          user_name: afterStatus.userName,
          remaining_quota: afterStatus.remainingQuota,
          api_captured: false,
          debug_posts: debugPostResponses.slice(0, 5),
          dom_summary: domFallback.summaryText,
          overall_confidence: null,
          max_segment_conf: null,
          threshold: opts.threshold,
          passed: highRisk.length === 0,
          labels_ratio: null,
          high_risk_segments: highRisk,
          segments,
        },
        opts.outFile,
        0
      );
    }

    outputAndExit(
      {
        ok: false,
        error_code: "timeout",
        message: `等待朱雀检测结果超时（${opts.timeoutMs}ms）。可尝试加 --headed 查看页面状态。`,
      },
      opts.outFile,
      2
    );
  } catch (err) {
    await context.close().catch(() => {});
    outputAndExit(
      {
        ok: false,
        error_code: "runtime_error",
        message: err && err.message ? err.message : String(err),
      },
      opts.outFile,
      2
    );
  }
}

main();
