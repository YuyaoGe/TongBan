#!/usr/bin/env python3
"""导入吕姗珊交付的儿童画像（头像 + 资料.txt），生成童伴所需的全部数据。

用法：
    python3 scripts/import_children.py [交付目录]
    默认交付目录：data/source/儿童画像交付_头像与资料

头像覆盖：把图片放到 data/source/头像覆盖/<child_id>.jpg（如 child_026.jpg），导入时优先使用它替换交付目录里的原头像。

头像覆盖：把图片放到 data/source/头像覆盖/<child_id>.jpg（如 child_026.jpg），导入时优先使用它替换交付目录里的原头像。

输入：每个孩子一个子目录 `NNN_名字/`，内含 `头像.png`、`资料.txt`（固定格式的“儿童个性画像”）。

输出：
    data/seed/children/child_NNN.json         结构化画像（解析自资料.txt）
    data/kb/children/NNN_名字.md               导入“幼儿档案”知识库的可读版本
    data/kb/children/00_幼儿名册.md            30 人名册（编号、姓名、月龄、场景、兴趣）
    tongban/src/renderer/assets/children/children.json   界面用的精简信息（头像卡片）
    tongban/src/renderer/assets/children/avatars/child_NNN.jpg   256px 头像
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
import tempfile
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SRC = ROOT / "data/source/儿童画像交付_头像与资料"
OUT_JSON = ROOT / "data/seed/children"
OUT_KB = ROOT / "data/kb/children"
OUT_ASSETS = ROOT / "tongban/src/renderer/assets/children"
OVERRIDE_DIR = ROOT / "data/source/头像覆盖"

SECTION_RE = re.compile(r"^([一二三四五六七八九十]+)、(.+)$")
DOMAIN_RE = re.compile(r"^【(.+?)】$")
DOMAIN_KEYS = {"语言": "语言", "认知": "认知", "感知与感觉反应": "感统", "运动": "运动", "社会情绪": "社会情绪"}


def kv(line: str) -> tuple[str, str] | None:
    if "：" not in line:
        return None
    k, v = line.split("：", 1)
    return k.strip(), v.strip()


def parse(text: str) -> dict:
    text = text.lstrip("\ufeff")
    sections: dict[str, list[str]] = {}
    current = "_head"
    for raw in text.splitlines():
        line = raw.strip()
        if not line or set(line) <= {"="}:
            continue
        m = SECTION_RE.match(line)
        if m:
            current = m.group(2)
            sections[current] = []
            continue
        sections.setdefault(current, []).append(line)

    basic = dict(filter(None, (kv(l) for l in sections.get("基本信息", []))))
    name = basic.get("姓名", "").replace("（虚构）", "")
    age_text = basic.get("月龄", "")
    m = re.match(r"(\d+)个月", age_text)
    age_months = int(m.group(1)) if m else None
    days = re.search(r"(\d+)日龄", age_text)

    # 发展表现：按【领域】分组，保留每条“标签：内容”
    domains: dict[str, list[dict]] = {}
    cur = None
    for line in sections.get("发展表现", []):
        dm = DOMAIN_RE.match(line)
        if dm:
            label = dm.group(1)
            cur = next((v for k, v in DOMAIN_KEYS.items() if label.startswith(k)), label)
            domains[cur] = []
            continue
        if cur is None:
            continue
        pair = kv(line)
        if not pair:
            continue
        k, v = pair
        if k == "观察状态" and domains[cur]:
            domains[cur][-1]["status"] = v
        elif k == "支持条件" and domains[cur]:
            domains[cur][-1]["support"] = v
        else:
            domains[cur].append({"aspect": k, "observation": v})

    interest = dict(filter(None, (kv(l) for l in sections.get("兴趣与互动支持", []))))
    goals = [l.lstrip("－-").strip() for l in sections.get("拟议支持方向（待讨论）", []) if l.startswith(("－", "-"))]
    care = dict(filter(None, (kv(l) for l in sections.get("活动约束与照护要求", []))))
    status_lines = sections.get("最近一次记录的状态", [])
    status = {"recorded_at": "", "text": ""}
    for l in status_lines:
        p = kv(l)
        if p and p[0] == "记录时间":
            status["recorded_at"] = p[1]
        elif not l.startswith("这只是"):
            status["text"] = l
    notes = []
    for l in sections.get("观察与反馈摘录", []):
        mm = re.match(r"(\d{4}-\d{2}-\d{2})｜(.+?)：(.+)", l)
        if mm:
            notes.append({"date": mm.group(1), "type": mm.group(2), "text": mm.group(3)})

    interests = [s.strip() for s in re.split(r"[；;、]", interest.get("兴趣偏好", "").rstrip("。")) if s.strip()]
    return {
        "child_id": basic.get("儿童ID", ""),
        "no": basic.get("编号", ""),
        "name": name,
        "age_months": age_months,
        "age_days": int(days.group(1)) if days else None,
        "age_text": age_text,
        "age_baseline_date": basic.get("年龄基准日", ""),
        "language_env": basic.get("语言环境", ""),
        "setting": basic.get("照护或活动场景", ""),
        "class_name": basic.get("班级", ""),
        "domains": domains,
        "interests": interests,
        "communication": interest.get("适合的沟通方式", ""),
        "support": interest.get("有效支持方式", ""),
        "engagement": interest.get("参与特点", ""),
        "proposed_goals": goals,
        "care": {"allergy": care.get("过敏信息", ""), "restrictions": care.get("活动限制", ""), "other": care.get("其他照护要求", "")},
        "latest_status": status,
        "notes": notes,
        "meta": {"fictional": True, "source": "吕姗珊交付·儿童画像交付_头像与资料（2026-11-19）"},
    }


def age_band(m: int | None) -> str:
    if m is None:
        return "未知"
    if m < 12:
        return "0–12 月龄"
    if m < 24:
        return "12–24 月龄"
    if m < 36:
        return "24–36 月龄"
    return "3–6 岁"


def kb_markdown(c: dict, raw: str) -> str:
    head = (
        f"# 幼儿档案：{c['name']}（编号 {c['no']}，{c['child_id']}）\n\n"
        f"检索关键词：{c['name']} {c['child_id']} 编号{c['no']} 月龄{c['age_months']}个月 {age_band(c['age_months'])} {c['setting']} "
        f"兴趣：{'、'.join(c['interests'])}\n\n"
        "以下为原始画像资料（虚构儿童、模拟观察，非诊断）：\n\n"
    )
    return head + "```text\n" + raw.lstrip("\ufeff").strip() + "\n```\n"


def image_size(path: Path) -> tuple[int, int]:
    out = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(path)], check=True, capture_output=True, text=True).stdout
    w = int(re.search(r"pixelWidth:\s*(\d+)", out).group(1))
    h = int(re.search(r"pixelHeight:\s*(\d+)", out).group(1))
    return w, h


def make_avatar(src: Path, dst: Path) -> None:
    """居中裁成正方形（顺带去掉原图角落的水印），缩到 256，输出 JPEG。"""
    w, h = image_size(src)
    side = int(min(w, h) * 0.88)  # 轻微内缩，切掉原图四角的水印
    with tempfile.TemporaryDirectory() as tmp:
        cropped = Path(tmp) / "square.jpg"
        subprocess.run(
            ["sips", "-s", "format", "jpeg", "--cropToHeightWidth", str(side), str(side), str(src), "--out", str(cropped)],
            check=True, capture_output=True,
        )
        subprocess.run(
            ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "82", "-Z", "256", str(cropped), "--out", str(dst)],
            check=True, capture_output=True,
        )


def main() -> None:
    src = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else DEFAULT_SRC
    if not src.exists():
        sys.exit(f"找不到交付目录：{src}")
    dirs = sorted(d for d in src.iterdir() if d.is_dir() and (d / "资料.txt").exists())
    if not dirs:
        sys.exit("交付目录里没有 NNN_名字/资料.txt")

    for out in (OUT_JSON, OUT_KB):
        out.mkdir(parents=True, exist_ok=True)
        for f in out.iterdir():
            if f.is_file():
                f.unlink()
    avatars = OUT_ASSETS / "avatars"
    avatars.mkdir(parents=True, exist_ok=True)
    for f in avatars.iterdir():
        f.unlink()

    children, ui = [], []
    for d in dirs:
        raw = (d / "资料.txt").read_text(encoding="utf-8")
        c = parse(raw)
        if not c["child_id"] or not c["name"]:
            print(f"跳过（缺少 ID 或姓名）：{d.name}")
            continue
        children.append(c)
        (OUT_JSON / f"{c['child_id']}.json").write_text(json.dumps(c, ensure_ascii=False, indent=2), encoding="utf-8")
        (OUT_KB / f"{c['no']}_{c['name']}.md").write_text(kb_markdown(c, raw), encoding="utf-8")
        avatar = next((p for p in (OVERRIDE_DIR / f"{c['child_id']}.jpg", OVERRIDE_DIR / f"{c['child_id']}.png", d / "头像.png") if p.exists()), d / "头像.png")
        if avatar.exists():
            make_avatar(avatar, avatars / f"{c['child_id']}.jpg")
        ui.append({
            "id": c["child_id"], "no": c["no"], "name": c["name"],
            "ageMonths": c["age_months"], "ageDays": c["age_days"], "ageText": c["age_text"],
            "baselineDate": c["age_baseline_date"], "setting": c["setting"],
            "interests": c["interests"], "goals": c["proposed_goals"],
            "allergy": c["care"]["allergy"], "latestStatus": c["latest_status"]["text"],
            "latestStatusAt": c["latest_status"]["recorded_at"],
            "languageEnv": c["language_env"], "communication": c["communication"],
            "support": c["support"], "engagement": c["engagement"],
            "restrictions": c["care"]["restrictions"], "otherCare": c["care"]["other"],
            "domains": c["domains"], "notes": c["notes"],
            "rawText": raw.lstrip("\ufeff").strip(),
            "rawText": raw.lstrip("\ufeff").strip(),
            "latestStatusAt": c["latest_status"]["recorded_at"],
            "languageEnv": c["language_env"], "communication": c["communication"],
            "support": c["support"], "engagement": c["engagement"],
            "restrictions": c["care"]["restrictions"], "otherCare": c["care"]["other"],
            "domains": c["domains"], "notes": c["notes"],
            "avatar": f"{c['child_id']}.jpg" if avatar.exists() else None,
        })

    rows = "\n".join(
        f"| {c['no']} | {c['name']} | {c['child_id']} | {c['age_text']} | {age_band(c['age_months'])} | {c['setting']} | {'、'.join(c['interests'])} |"
        for c in children
    )
    (OUT_KB / "00_幼儿名册.md").write_text(
        "# 幼儿名册（30 名虚构儿童，跨年龄样本集，不是同一班级）\n\n"
        f"年龄基准日：{children[0]['age_baseline_date']}。查某个孩子的详细情况，请按姓名或编号检索其档案。\n\n"
        "| 编号 | 姓名 | 儿童ID | 月龄 | 月龄段 | 场景 | 兴趣 |\n|---|---|---|---|---|---|---|\n" + rows + "\n",
        encoding="utf-8",
    )
    (OUT_ASSETS / "children.json").write_text(json.dumps(ui, ensure_ascii=False, indent=2), encoding="utf-8")
    # 主进程（记忆整理）用的名册：只要编号和名字
    roster_rows = "\n".join(f"  {{ id: '{c['id']}', name: '{c['name']}' }}," for c in ui)
    (ROOT / "tongban/src/shared/tongban/roster.ts").write_text(
        "/**\n * 内置 30 名儿童的编号与名字（主进程用：记忆整理时按名字认出对话里说的是谁）。\n"
        " * 由 scripts/import_children.py 与 renderer/assets/children/children.json 同步生成，不要手改。\n */\n"
        "export const TONGBAN_BUILTIN_ROSTER: ReadonlyArray<{ id: string; name: string }> = [\n"
        + roster_rows + "\n]\n",
        encoding="utf-8",
    )
    print(f"已导入 {len(children)} 名儿童；头像 {sum(1 for _ in avatars.iterdir())} 张")


if __name__ == "__main__":
    main()
