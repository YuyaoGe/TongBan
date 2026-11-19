#!/usr/bin/env python3
"""生成童伴的模拟数据（确定性：固定随机种子，重复运行结果一致）。

注意：幼儿画像已改用吕姗珊交付的真实格式数据，由 scripts/import_children.py 生成；
本脚本只再生成课程部分（模拟幼儿生成函数保留备查，不再写盘）。

产出：
  data/kb/courses/*.md              课程活动卡片，导入“课程资源库”知识库（示例数据，待替换为正式课程）
  data/kb/courses/00_发展里程碑参考.md

用法：python3 scripts/gen_seed_data.py
"""
from __future__ import annotations

import json
import random
from datetime import date, timedelta
from pathlib import Path

from course_cards import COURSE_CARDS, MILESTONES_MD

ROOT = Path(__file__).resolve().parent.parent
TODAY = date(2026, 11, 19)
RNG = random.Random(20261119)

DOMAINS = ["语言", "认知", "感统", "运动", "社会情绪"]
LEVELS = ["落后", "适龄", "超前"]

# 30 个化名（不含真实信息）
NAMES = [
    ("乐乐", "男"), ("朵朵", "女"), ("豆豆", "男"), ("小满", "女"), ("糖糖", "女"), ("壮壮", "男"),
    ("果果", "女"), ("天天", "男"), ("米粒", "女"), ("安安", "男"), ("悠悠", "女"), ("毛毛", "男"),
    ("可可", "女"), ("嘟嘟", "男"), ("星星", "女"), ("阳阳", "男"), ("贝贝", "女"), ("皮皮", "男"),
    ("妞妞", "女"), ("小宝", "男"), ("圆圆", "女"), ("多多", "男"), ("甜甜", "女"), ("浩浩", "男"),
    ("诺诺", "女"), ("团团", "男"), ("笑笑", "女"), ("小虎", "男"), ("苗苗", "女"), ("航航", "男"),
]

# 月龄分布：前 3 个是刻意设定的典型画像（26/30/18 月）；之后乳儿班 8 人、托小班 9 人、托大班 10 人
AGE_PLAN = [26, 30, 18] + [6, 7, 8, 9, 10, 10, 11, 11] + [12, 13, 14, 15, 16, 19, 20, 21, 23] + [24, 25, 26, 27, 28, 29, 31, 32, 34, 35]


def band(m: int) -> str:
    return "乳儿班" if m < 12 else ("托小班" if m < 24 else "托大班")


# 各领域 × 年龄段 × 水平 的表现描述
DESC = {
    "语言": {
        "乳儿班": {"落后": "很少发出咿呀声，对叫名字反应不明显", "适龄": "能发出“ba”“ma”等音节，叫名字会转头", "超前": "能有意识地叫“妈妈”，会用手势表示“再见”"},
        "托小班": {"落后": "只会说 1–3 个词，多用手指和哭闹表达需求", "适龄": "会说 10–50 个词，能听懂简单指令", "超前": "已能说两词句（如“妈妈抱”“要水水”）"},
        "托大班": {"落后": "以叠词和单词为主（如“狗狗”“抱抱”），还不会说两词句", "适龄": "能说 3–5 个字的短句，会问“这是什么”", "超前": "能完整复述简单故事，会用“因为”“然后”"},
    },
    "认知": {
        "乳儿班": {"落后": "对藏起来的玩具很快失去兴趣", "适龄": "会找被布盖住的玩具", "超前": "会模仿敲、摇等动作，探索因果"},
        "托小班": {"落后": "对形状盒、套杯兴趣低，操作坚持不到 1 分钟", "适龄": "能完成 2–3 块的形状配对，会指认图片", "超前": "能按颜色简单分类，会搭 4 块以上积木"},
        "托大班": {"落后": "颜色、大小概念尚不稳定", "适龄": "能区分大小、多少，能拼 4–6 块拼图", "超前": "能点数到 10，能按两个特征分类"},
    },
    "感统": {
        "乳儿班": {"落后": "对新材质（沙、水、毛绒）有明显回避", "适龄": "喜欢抓握不同材质的物品", "超前": "主动探索多种触感，喜欢被举高摇晃"},
        "托小班": {"落后": "对噪音和触碰敏感，容易哭闹", "适龄": "能接受玩沙玩水，喜欢荡秋千", "超前": "平衡感好，喜欢旋转和攀爬"},
        "托大班": {"落后": "走平衡木害怕，容易被衣服标签等触感困扰", "适龄": "能走宽平衡木，接受多种感官游戏", "超前": "身体协调好，喜欢挑战跳跃和翻滚"},
    },
    "运动": {
        "乳儿班": {"落后": "俯卧抬头不稳，还不会独坐", "适龄": "能独坐，开始爬行", "超前": "能扶站，开始扶物走"},
        "托小班": {"落后": "走路还不稳，经常摔倒", "适龄": "能独立走稳，会蹲下捡东西", "超前": "能跑，能扶栏杆上下楼梯"},
        "托大班": {"落后": "双脚跳还不会，跑步容易摔", "适龄": "能双脚跳，会踢球", "超前": "能单脚站 2–3 秒，会骑三轮车"},
    },
    "社会情绪": {
        "乳儿班": {"落后": "很少与人对视微笑，安抚困难", "适龄": "会对熟悉的人笑，有一定陌生人焦虑", "超前": "喜欢与人互动游戏（如躲猫猫）"},
        "托小班": {"落后": "分离焦虑明显，入园常哭闹 30 分钟以上", "适龄": "能在老师安抚下平复，会平行游戏", "超前": "会主动给同伴递玩具"},
        "托大班": {"落后": "很少主动和同伴互动，不愿分享", "适龄": "能参与简单的轮流游戏", "超前": "会安慰哭泣的同伴，能遵守简单规则"},
    },
}

TRAIT_OPTIONS = {
    "指令遵循": ["较好", "一般", "较差"],
    "注意力": ["约 1–2 分钟", "约 3–5 分钟", "约 5–10 分钟"],
    "活动水平": ["偏安静", "适中", "爱动"],
    "情绪调节": ["容易平复", "一般", "易哭闹"],
}
INTERESTS = ["小动物", "汽车", "积木", "绘本", "音乐儿歌", "玩水", "玩沙", "球类", "涂鸦", "过家家", "恐龙", "交通工具"]
ALLERGIES = [[], [], [], [], ["鸡蛋"], ["牛奶蛋白"], ["花生"], []]

# 刻意安排的“典型画像”，便于测试（下标 → 设定）
SCENARIOS = {
    0: {"name": ("乐乐", "男"), "months": 26, "levels": {"语言": "落后", "社会情绪": "落后", "运动": "超前"},
        "traits": {"指令遵循": "较差", "注意力": "约 1–2 分钟", "活动水平": "爱动"}, "interests": ["小动物", "汽车"],
        "goals": ["促进两词句表达", "增加与同伴的互动"]},
    1: {"name": ("朵朵", "女"), "months": 30, "levels": {"认知": "超前", "社会情绪": "落后"},
        "traits": {"注意力": "约 5–10 分钟", "活动水平": "偏安静"}, "interests": ["积木", "绘本"],
        "goals": ["学习轮流与分享", "在小组活动中表达自己"]},
    2: {"name": ("豆豆", "男"), "months": 18, "levels": {"运动": "落后"},
        "traits": {"活动水平": "偏安静"}, "interests": ["音乐儿歌"], "goals": ["独立走稳", "增加大运动兴趣"]},
}


def make_child(i: int) -> dict:
    sc = SCENARIOS.get(i, {})
    name, gender = sc.get("name", NAMES[i])
    months = sc.get("months", AGE_PLAN[i])
    days = RNG.randint(0, 27)
    birth = TODAY - timedelta(days=int(months * 30.44) + days)
    cls = band(months)
    domains = {}
    for d in DOMAINS:
        level = sc.get("levels", {}).get(d) or RNG.choices(LEVELS, weights=[1, 8, 1])[0]
        domains[d] = {"level": level, "desc": DESC[d][cls][level], "assessed_at": (TODAY - timedelta(days=RNG.randint(3, 40))).isoformat()}
    traits = {k: sc.get("traits", {}).get(k) or RNG.choice(v) for k, v in TRAIT_OPTIONS.items()}
    interests = sc.get("interests") or RNG.sample(INTERESTS, 2)
    weak = [d for d, v in domains.items() if v["level"] == "落后"]
    goals = sc.get("goals") or ([f"支持{d}领域发展" for d in weak[:2]] or ["保持全面发展，丰富游戏体验"])
    return {
        "child_id": f"C{i + 1:03d}",
        "name": name,
        "nickname": name,
        "gender": gender,
        "birth_date": birth.isoformat(),
        "age_months": months,
        "class": cls,
        "enroll_date": (TODAY - timedelta(days=RNG.randint(30, 300))).isoformat(),
        "domains": domains,
        "traits": {**traits, "兴趣": interests},
        "health": {
            "过敏": RNG.choice(ALLERGIES),
            "睡眠": RNG.choice(["午睡约 1.5 小时", "午睡约 2 小时", "入睡较慢，需要安抚", "午睡 1 小时左右易醒"]),
            "饮食": RNG.choice(["进食良好", "偏挑食，不爱吃蔬菜", "进食慢", "食量偏小"]),
        },
        "current_goals": goals,
        "meta": {"source": "synthetic", "generator": "scripts/gen_seed_data.py", "updated_at": TODAY.isoformat()},
    }


def child_md(c: dict) -> str:
    lines = [
        f"# 幼儿档案：{c['name']}（{c['child_id']}）",
        "",
        f"- 编号：{c['child_id']}",
        f"- 化名：{c['name']}　性别：{c['gender']}",
        f"- 出生日期：{c['birth_date']}　月龄：{c['age_months']} 个月（截至 {TODAY.isoformat()}）",
        f"- 班级：{c['class']}　入托日期：{c['enroll_date']}",
        "",
        "## 五大领域发展情况",
    ]
    for d, v in c["domains"].items():
        lines.append(f"- **{d}**：{v['level']}。{v['desc']}（评估日期 {v['assessed_at']}）")
    t = c["traits"]
    lines += [
        "",
        "## 行为与个性特点",
        f"- 指令遵循：{t['指令遵循']}；注意力持续：{t['注意力']}；活动水平：{t['活动水平']}；情绪调节：{t['情绪调节']}",
        f"- 兴趣：{'、'.join(t['兴趣'])}",
        "",
        "## 健康摘要",
        f"- 过敏：{'、'.join(c['health']['过敏']) or '无已知过敏'}",
        f"- 睡眠：{c['health']['睡眠']}；饮食：{c['health']['饮食']}",
        "",
        "## 当前培养重点",
        *[f"- {g}" for g in c["current_goals"]],
        "",
        "> 数据来源：童伴模拟数据（非真实儿童），用于功能测试。",
        "",
    ]
    return "\n".join(lines)


def main() -> None:
    out_kb_courses = ROOT / "data/kb/courses"
    out_kb_courses.mkdir(parents=True, exist_ok=True)
    for old in out_kb_courses.glob("*"):
        old.unlink()

    (out_kb_courses / "00_发展里程碑参考.md").write_text(MILESTONES_MD, encoding="utf-8")
    for card in COURSE_CARDS:
        (out_kb_courses / f"{card['id']}_{card['title']}.md").write_text(render_card(card), encoding="utf-8")

    # 界面用的课程卡片（幼儿资料页“相关资料”按月龄匹配展示）
    ui = ROOT / "tongban/src/renderer/assets/children/courses.json"
    ui.write_text(json.dumps([{**c, "age": list(c["age"])} for c in COURSE_CARDS], ensure_ascii=False, indent=1), encoding="utf-8")

    # 界面用的课程卡片（幼儿资料页“相关资料”按月龄匹配展示）
    ui = ROOT / "tongban/src/renderer/assets/children/courses.json"
    ui.write_text(json.dumps([{**c, "age": list(c["age"])} for c in COURSE_CARDS], ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"courses: {len(COURSE_CARDS)}")


def render_card(c: dict) -> str:
    return "\n".join([
        f"# 活动：{c['title']}",
        "",
        f"- 资源编号：{c['id']}",
        f"- 适用月龄：{c['age'][0]}–{c['age'][1]} 个月",
        f"- 领域：{'、'.join(c['domains'])}",
        f"- 类型：{c['type']}　场地：{c['place']}　时长：{c['minutes']} 分钟",
        f"- 准备材料：{c['materials']}",
        "",
        "## 活动目标",
        *[f"- {x}" for x in c["goals"]],
        "",
        "## 步骤（老师怎么做、怎么说）",
        *[f"{i}. {x}" for i, x in enumerate(c["steps"], 1)],
        "",
        "## 观察要点",
        *[f"- {x}" for x in c["observe"]],
        "",
        "## 安全提示",
        *[f"- {x}" for x in c["safety"]],
        "",
        "## 难度调整",
        f"- 降低难度：{c['easier']}",
        f"- 提高难度：{c['harder']}",
        "",
        "> 来源：童伴示例课程（团队编写，参考公开的婴幼儿发展里程碑），待替换为北师大正式课程包。",
        "",
    ])


if __name__ == "__main__":
    main()
