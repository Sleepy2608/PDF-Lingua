#!/usr/bin/env python3
"""Sync Jira PDFL issues (from exported CSV) to GitHub Issues.

Usage:
    python .jira/jira_to_github_issues.py --dry-run
    python .jira/jira_to_github_issues.py --apply

Rules live in .agents/jira/jira-edits.md.
"""

import argparse
import csv
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

DEVELOPER = os.environ.get("GITHUB_REPOSITORY", "Sleepy2608/PDF-Lingua")
CSV_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "PDFL_issues.csv")

GITHUB_API = "https://api.github.com"

TYPE_MAP = {
    "Task": "Task",
    "Subtask": "Task",
    "Sub-task": "Task",
    "Story": "Feature",
    "Bug": "Bug",
}

ASSIGNEE_MAP = {
    "Nguyễn Lê Huy Tâm": "Sleepy2608",
    "Đình Chấn Huỳnh": "Chan-2006",
}

# Sprint dates from .jira/Sprint_Plan.md (end date of each sprint).
SPRINTS = {
    "Sprint 1": {"due_on": "2026-10-20T12:00:00Z", "state": "closed"},
    "Sprint 2": {"due_on": "2026-10-27T12:00:00Z", "state": "closed"},
    "Sprint 3": {"due_on": "2026-11-03T12:00:00Z", "state": "closed"},
    "Sprint 4": {"due_on": "2026-11-10T12:00:00Z", "state": "closed"},
    "Sprint 5": {"due_on": "2026-11-17T12:00:00Z", "state": "closed"},
    "Sprint 6": {"due_on": "2026-11-24T12:00:00Z", "state": "closed"},
    "Sprint 7": {"due_on": "2026-11-30T12:00:00Z", "state": "open"},
    "Sprint 8": {"due_on": "2026-12-07T12:00:00Z", "state": "open"},
}

PRIMARY_LABELS = {"enhancement", "bug", "documentation", "testing", "adjustment"}
SECONDARY_LABELS = {"frontend", "python", "monetization", "github_actions", "dependencies"}

FIX_KEYWORDS = [
    "sửa lỗi", "khắc phục", "debug", "crash", "fix ",
]
DOC_KEYWORDS = [
    "tài liệu api", "viết tài liệu", "thiết kế", "sơ đồ", "use case", "usecase",
    "erd", "lược đồ", "kiến trúc", "viết báo cáo", "báo cáo phân tích",
    "báo cáo tổng kết", "báo cáo đồ án", "readme", "hướng dẫn", "slide",
    "thuyết trình", "kịch bản", "demo/script", "soạn demo", "đặc tả",
    "xác định", "chốt danh sách", "phân tích", "openapi", "swagger",
    "điều khoản và bảo mật", "phương thức kiếm tiền", "chiến lược",
]
TEST_KEYWORDS = [
    "kiểm thử", "unit test", "test case", "uat", "testing", "thử nghiệm",
    "benchmark", "đánh giá thời gian", "đánh giá khả năng",
    "kiểm tra khởi chạy", "kiểm tra tính nhất quán", "kiểm tra an toàn file",
    "kiểm tra xác thực và phân quyền", "kiểm tra các lỗi phổ biến",
    "kiểm tra nhiều request đồng thời", "kiểm tra việc xử lý file lớn",
    "kiểm tra trên môi trường", "kiểm tra sau khi deploy",
    "kiểm tra quy trình cập nhật", "kiểm tra khả năng",
]
ADJUST_KEYWORDS = [
    "chỉnh sửa", "điều chỉnh", "cập nhật", "tối ưu", "cải thiện",
    "refactor", "restruct", "update",
]
BUILD_KEYWORDS = [
    "xây dựng", "tạo mới", "thiết lập", "cấu hình", "tích hợp",
    "triển khai", "thêm ", "bổ sung", "cho phép", "hỗ trợ",
]

FRONTEND_KEYWORDS = [
    "giao diện", "frontend", "ui/ux", "trang chủ", "trang đăng ký",
    "trang đăng nhập", "trang thông tin", "trang giới thiệu", "trang so sánh",
    "trang tổng quan", "trang web", "landing", "dashboard", "responsive",
    "dark mode", "kéo thả", "thanh điều hướng", "hiển thị",
]
PYTHON_KEYWORDS = ["python", "fastapi", "pymupdf", "tesseract", "ocr", "deep-translator"]
MONETIZATION_KEYWORDS = ["ultra plan", "kiếm tiền", "quảng cáo", "tài trợ", "monetization"]
GITHUB_ACTIONS_KEYWORDS = ["ci/cd", "github actions", "workflow"]
DEPENDENCIES_KEYWORDS = ["nâng cấp thư viện", "cập nhật thư viện", "dependencies"]


def contains_any(text, keywords):
    return any(k in text for k in keywords)


def classify(row):
    summary = row["Summary"].strip()
    lower = summary.lower()

    if row["Issue Type"] == "Bug":
        primary = "bug"
    elif contains_any(lower, FIX_KEYWORDS):
        primary = "bug"
    elif contains_any(lower, TEST_KEYWORDS):
        primary = "testing"
    elif contains_any(lower, DOC_KEYWORDS):
        primary = "documentation"
    elif contains_any(lower, ADJUST_KEYWORDS) and not contains_any(lower, BUILD_KEYWORDS):
        primary = "adjustment"
    else:
        primary = "enhancement"

    secondary = []
    if contains_any(lower, MONETIZATION_KEYWORDS):
        secondary.append("monetization")
    if primary != "documentation":
        if contains_any(lower, FRONTEND_KEYWORDS):
            secondary.append("frontend")
        if contains_any(lower, PYTHON_KEYWORDS):
            secondary.append("python")
    if contains_any(lower, GITHUB_ACTIONS_KEYWORDS):
        secondary.append("github_actions")
    if contains_any(lower, DEPENDENCIES_KEYWORDS):
        secondary.append("dependencies")

    labels = [primary] + secondary[:2]
    return primary, secondary[:2], labels


def parse_csv(path):
    with open(path, encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    issues = []
    for row in rows:
        if row["Issue Type"] == "Epic":
            continue
        key = row["Issue key"].strip()
        summary = row["Summary"].strip()
        sprint = (row["Sprint"] or "").strip()
        status = (row["Status"] or "").strip()
        issue_type = TYPE_MAP.get(row["Issue Type"].strip())
        if not issue_type:
            raise ValueError(f"Unsupported Jira type for {key}: {row['Issue Type']}")

        assignee_name = (row["Assignee"] or "").strip()
        if assignee_name and assignee_name != "Unassigned":
            if assignee_name not in ASSIGNEE_MAP:
                raise ValueError(f"Unmapped assignee for {key}: {assignee_name}")
            assignee = ASSIGNEE_MAP[assignee_name]
        else:
            assignee = None

        if sprint and sprint not in SPRINTS:
            raise ValueError(f"Unknown sprint for {key}: {sprint}")

        primary, secondary, labels = classify(row)
        issues.append({
            "key": key,
            "summary": summary,
            "title": f"[{key}] {summary}",
            "jira_type": row["Issue Type"].strip(),
            "type": issue_type,
            "status": status,
            "sprint": sprint or None,
            "assignee": assignee,
            "labels": labels,
            "primary_label": primary,
            "secondary_labels": secondary,
            "priority": (row["Priority"] or "").strip(),
            "story_points": (row["Story Points"] or "").strip(),
            "parent_key": (row["Parent Key"] or "").strip(),
            "parent_summary": (row["Parent Summary"] or "").strip(),
        })
    return issues


def issue_body(item):
    lines = [
        f"## Jira metadata",
        f"- **Jira:** {item['key']}",
        f"- **Jira type:** {item['jira_type']}",
        f"- **Jira status:** {item['status']}",
        f"- **Sprint:** {item['sprint'] or 'Không có'}",
    ]
    if item["priority"]:
        lines.append(f"- **Priority:** {item['priority']}")
    if item["story_points"]:
        lines.append(f"- **Story points:** {item['story_points']}")
    if item["parent_key"]:
        parent = item["parent_key"]
        if item["parent_summary"]:
            parent += f" - {item['parent_summary']}"
        lines.append(f"- **Epic:** {parent}")
    lines.append("")
    lines.append("## Description")
    lines.append(item["summary"])
    return "\n".join(lines)


def gh_token():
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        return token
    out = subprocess.check_output(["gh", "auth", "token"], text=True).strip()
    if not out:
        raise RuntimeError("No GitHub token (run gh auth login)")
    return out


class GitHubClient:
    def __init__(self, token, repo):
        self.token = token
        self.repo = repo

    def request(self, method, path, payload=None, retries=5):
        url = f"{GITHUB_API}{path}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
            "User-Agent": "pdflingua-jira-sync",
        }
        last_err = None
        for attempt in range(retries):
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=60) as resp:
                    raw = resp.read().decode("utf-8")
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as e:
                body = e.read().decode("utf-8", errors="replace")
                last_err = (e.code, body)
                if e.code in (403, 429, 500, 502, 503, 504) and attempt < retries - 1:
                    wait = e.headers.get("Retry-After")
                    wait = int(wait) if wait and wait.isdigit() else 2 ** attempt
                    time.sleep(min(wait, 60))
                    continue
                raise RuntimeError(f"{method} {path} failed: {e.code} {body}") from e
            except urllib.error.URLError as e:
                last_err = str(e)
                if attempt < retries - 1:
                    time.sleep(2 ** attempt)
                    continue
                raise RuntimeError(f"{method} {path} failed: {e}") from e
        raise RuntimeError(f"{method} {path} failed: {last_err}")

    def get_milestones(self):
        result = {}
        page = 1
        while True:
            data = self.request("GET", f"/repos/{self.repo}/milestones?state=all&per_page=100&page={page}")
            if not data:
                break
            for m in data:
                result[m["title"]] = m
            if len(data) < 100:
                break
            page += 1
        return result

    def create_milestone(self, title, due_on, state):
        return self.request("POST", f"/repos/{self.repo}/milestones", {
            "title": title,
            "state": state,
            "due_on": due_on,
        })

    def list_existing_issue_keys(self):
        keys = set()
        page = 1
        while True:
            data = self.request("GET", f"/repos/{self.repo}/issues?state=all&per_page=100&page={page}")
            if not data:
                break
            for issue in data:
                title = issue.get("title", "")
                if title.startswith("[PDFL-"):
                    key = title[1:title.index("]")]
                    keys.add(key)
            if len(data) < 100:
                break
            page += 1
        return keys

    def create_issue(self, item, milestone_number):
        payload = {
            "title": item["title"],
            "body": issue_body(item),
            "labels": item["labels"],
            "type": item["type"],
        }
        if milestone_number:
            payload["milestone"] = milestone_number
        if item["assignee"]:
            payload["assignees"] = [item["assignee"]]
        issue = self.request("POST", f"/repos/{self.repo}/issues", payload)
        return issue

    def close_issue(self, number):
        return self.request("PATCH", f"/repos/{self.repo}/issues/{number}", {
            "state": "closed",
            "state_reason": "completed",
        })


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--workers", type=int, default=1)
    parser.add_argument("--delay", type=float, default=1.5)
    args = parser.parse_args()

    if not args.dry_run and not args.apply:
        parser.error("Pass --dry-run or --apply")

    items = parse_csv(CSV_PATH)
    if args.limit:
        items = items[: args.limit]

    from collections import Counter
    label_counts = Counter(l for i in items for l in i["labels"])
    label_counts_primary = Counter(i["primary_label"] for i in items)
    type_counts = Counter(i["type"] for i in items)
    state_counts = Counter("closed" if i["status"] in ("Done", "Closed", "Resolved") else "open" for i in items)

    print(f"Repo: {DEVELOPER}")
    print(f"Items (non-epic): {len(items)}")
    print(f"Issue types: {dict(type_counts)}")
    print(f"Target states: {dict(state_counts)}")
    print(f"Primary labels: {dict(label_counts_primary)}")
    print(f"All labels: {dict(label_counts)}")
    print("Milestones:", {k: v["state"] for k, v in SPRINTS.items()})

    if args.dry_run:
        print("\n--- DRY RUN ---")
        for i in items:
            print(f"{i['key']}\t{i['type']}\t{i['status']}\t{i['sprint'] or '-'}\t{i['assignee'] or '-'}\t{','.join(i['labels'])}\t{i['summary'][:90]}")
        return

    client = GitHubClient(gh_token(), DEVELOPER)

    existing_keys = client.list_existing_issue_keys()
    existing_milestones = client.get_milestones()

    for title, meta in SPRINTS.items():
        if title in existing_milestones:
            print(f"Milestone exists: {title}")
            continue
        created = client.create_milestone(title, meta["due_on"], meta["state"])
        existing_milestones[title] = created
        print(f"Created milestone: {title} (#{created['number']}, {meta['state']})")

    todo = [i for i in items if i["key"] not in existing_keys]
    skipped = len(items) - len(todo)
    print(f"Existing: {skipped}, to create: {len(todo)}")

    created_issue_numbers = {}
    failures = []

    def create_one(item):
        milestone_number = None
        if item["sprint"]:
            milestone_number = existing_milestones[item["sprint"]]["number"]
        time.sleep(args.delay)
        return item, client.create_issue(item, milestone_number)

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(create_one, i): i for i in todo}
        done = 0
        for fut in as_completed(futures):
            item = futures[fut]
            try:
                item, issue = fut.result()
                created_issue_numbers[item["key"]] = issue["number"]
                done += 1
                print(f"[{done}/{len(todo)}] Created {item['key']} -> #{issue['number']}")
            except Exception as e:
                failures.append((item["key"], str(e)))
                print(f"FAILED {item['key']}: {e}", file=sys.stderr)

    closed = 0
    close_failures = []
    to_close = [i for i in todo if i["key"] in created_issue_numbers and i["status"] in ("Done", "Closed", "Resolved")]

    def close_one(item):
        return item, client.close_issue(created_issue_numbers[item["key"]])

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(close_one, i): i for i in to_close}
        for fut in as_completed(futures):
            item = futures[fut]
            try:
                fut.result()
                closed += 1
            except Exception as e:
                close_failures.append((item["key"], str(e)))
                print(f"CLOSE FAILED {item['key']}: {e}", file=sys.stderr)

    print(f"\nSummary: created={len(created_issue_numbers)}, closed={closed}, skipped={skipped}, create_failed={len(failures)}, close_failed={len(close_failures)}")
    if failures:
        print("Create failures:", failures)
    if close_failures:
        print("Close failures:", close_failures)


if __name__ == "__main__":
    main()
