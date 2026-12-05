const SHA = /^[0-9a-f]{40}$/;
const LABEL_BLOCKED = /^(?:blocked|review.blocked|needs-human|needs-approval|security-blocked)$/i;

/** Issue labels are untrusted human-readable signals, not signed canonical decisions. */
function pullHead(pr) {
  return typeof pr?.headSha === "string" && SHA.test(pr.headSha) ? pr.headSha : null;
}

/** Advisory-only projection. GitHub issue/PR listing is not canonical gate evidence. */
export function compassAssessment(input) {
  const head = typeof input?.head === "string" ? input.head : "";
  const prs = Array.isArray(input?.pullRequests) ? input.pullRequests : [];
  const issues = Array.isArray(input?.issues) ? input.issues : [];
  if (!SHA.test(head)) return Object.freeze({
    status: "UNVERIFIED", priority: "verify-source",
    title: "Chưa xác minh mã nguồn",
    description: "Không có SHA GitHub hợp lệ. Chưa được phép kết luận dự án đã sẵn sàng.",
    nextStep: "Kiểm tra HEAD trực tiếp trên GitHub trước khi xác định việc tiếp theo.",
    qaPassed: false, productionAuthorized: false,
  });
  const blocked = issues.find(issue => Array.isArray(issue.labels)
    && issue.labels.some(label => LABEL_BLOCKED.test(label)));
  if (blocked) return Object.freeze({
    status: "BLOCKER_SIGNAL_UNVERIFIED", priority: "verify-blocker",
    title: "Phát hiện nhãn Issue cần kiểm tra", description: `Issue #${blocked.number} có nhãn cảnh báo do GitHub cung cấp; nhãn không chứng minh cổng review canonical đã BLOCKED.`,
    nextStep: `Mở Issue #${blocked.number}, đối chiếu WorkPackage, quyền và bằng chứng từ Hub trước khi xác định blocker.`,
    qaPassed: false, productionAuthorized: false,
  });
  const draft = prs.find(pr => pr.draft === true);
  if (draft) return Object.freeze({
    status: "DRAFT_REVIEW", priority: "source-review",
    title: "Có Draft PR cần xử lý", description: `PR #${draft.number} đang ở trạng thái Draft, không đồng nghĩa đã nghiệm thu.`,
    nextStep: `Đối chiếu diff PR #${draft.number} với SHA ${pullHead(draft) ?? "PR_HEAD_UNVERIFIED"}, xác minh bằng chứng rồi chuyển reviewer độc lập khi đủ điều kiện.`,
    qaPassed: false, productionAuthorized: false,
  });
  if (prs.length) return Object.freeze({
    status: "REVIEW_PENDING", priority: "independent-review",
    title: "Có Pull Request đang mở", description: `Đã thấy ${prs.length} PR mở trong giới hạn dữ liệu tải về; chưa xác minh human approval.`,
    nextStep: `Kiểm tra PR #${prs[0].number} tại SHA ${pullHead(prs[0]) ?? "PR_HEAD_UNVERIFIED"}, requested reviewers và QA thực trước khi cân nhắc bước tiếp.`,
    qaPassed: false, productionAuthorized: false,
  });
  if (issues.length) return Object.freeze({
    status: "ISSUE_TRIAGE", priority: "plan",
    title: "Có Issue cần phân loại", description: `Có ${issues.length} Issue trong phạm vi tải; chưa xác minh WorkPackage canonical.`,
    nextStep: `Mở Issue #${issues[0].number}, so khớp WorkPackage/Hiến pháp từ Hub rồi lập phạm vi xử lý.`,
    qaPassed: false, productionAuthorized: false,
  });
  return Object.freeze({
    status: "NO_OPEN_ITEMS_IN_SAMPLE", priority: "inspect-canonical",
    title: "Chưa thấy việc mở trong mẫu GitHub", description: "Danh sách được giới hạn; không chứng minh đã hoàn thành hoặc PASS Quality Gate.",
    nextStep: "Kiểm tra WorkPackage canonical trong Hub và các nhánh/PR ngoài danh sách đã tải.",
    qaPassed: false, productionAuthorized: false,
  });
}

/** Parser excludes PRs embedded in GitHub's issues endpoint; result is never a QA receipt. */
export function normalizeGitHubListing(rows, kind, limit = 20, repository = null) {
  // An expected repository must match the row URL exactly; never accept links to a different repo.
  if (repository !== null && (typeof repository !== "string" || !/^BlueDragon33\/[A-Za-z0-9_.-]+$/.test(repository))) return [];
  if (!Array.isArray(rows)) return [];
  const safeLimit = Number.isInteger(limit) ? Math.max(0, Math.min(limit, 50)) : 20;
  return rows.filter(row => row && typeof row === "object"
    && Number.isSafeInteger(row.number) && row.number > 0
    && typeof row.html_url === "string" && /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/(?:pull|issues)\/\d+$/.test(row.html_url)
    && (kind === "pull" ? row.html_url.includes("/pull/") : row.html_url.includes("/issues/"))
    && (repository === null || row.html_url.startsWith(`https://github.com/${repository}/`))
    && (kind !== "issue" || !row.pull_request))
    .slice(0, safeLimit).map(row => ({
      number: row.number, title: typeof row.title === "string" ? row.title.slice(0, 180) : "(Không có tiêu đề)",
      url: row.html_url, draft: kind === "pull" ? row.draft === true : false,
      headSha: kind === "pull" && typeof row.head?.sha === "string" && SHA.test(row.head.sha) ? row.head.sha : null,
      labels: Array.isArray(row.labels) ? row.labels
        .map(label => typeof label?.name === "string" ? label.name : "").filter(Boolean).slice(0, 20) : [],
    }));
}

export function isAllowedRepository(value, registered) {
  return typeof value === "string"
    && /^BlueDragon33\/[A-Za-z0-9_.-]+$/.test(value)
    && Array.isArray(registered) && registered.includes(value);
}

/** Normalize search text only; never rewrite labels, repository IDs or selection. */
function normalizeCompassSearch(value) {
  return value.normalize("NFC").toLowerCase().normalize("NFC");
}

/** One shared registry search result for both the list and the Graph highlights. */
export function filterCompassProjects(projects, query) {
  const needle = normalizeCompassSearch(query.trim());
  return projects.filter(project =>
    normalizeCompassSearch(`${project.name} ${project.repository} ${project.group}`).includes(needle),
  );
}


/** Published-source navigation choices, not a local ACTIVE-policy attestation. */
export const compassPolicySource = Object.freeze({ version: "1.5.0", revision: "6898ec66688452a68213c8be092dcaa130557018" });
export const compassDirectionOptions = Object.freeze([
  { id: "ONE_ROUND", label: "1 lượt", stop: "Hoàn thành tối đa một lượt có bằng chứng kiểm định; dừng tại cổng bắt buộc." },
  { id: "TWO_ROUNDS", label: "2 lượt", stop: "Hoàn thành tối đa hai lượt có bằng chứng kiểm định; dừng tại cổng bắt buộc." },
  { id: "FINISH_PRODUCT", label: "Hoàn thiện đợi Publish", stop: "Hoàn thiện toàn bộ phạm vi đã duyệt, QA và rollback; chờ Owner quyết định publish đúng SHA. Nghiệm thu thực tế, sửa phản hồi, rồi xin quyền merge riêng." },
  { id: "ONE_STEP", label: "1 bước", stop: "Hoàn thành một bước đã kiểm thử rồi dừng." },
  { id: "ONE_PACKAGE", label: "1 gói", stop: "Hoàn thành gói hiện tại, không mở gói khác." },
  { id: "UNTIL_REQUIRED_GATE", label: "Liên tục", stop: "Tiếp tục mọi gói đủ quyền; dừng ở cổng bắt buộc sau khi hết việc độc lập đủ điều kiện." },
].map(Object.freeze));

/** Bind handoff text to the observed repo HEAD and request generation, not a canonical WorkPackage. */
export function compassPromptDraft(input) {
  const { repository, head, request, mode, requirements, terminalResult } = input;
  const direction = compassDirectionOptions.find(option => option.id === mode);
  if (!direction || !isAllowedRepository(repository, [repository]) || typeof head !== "string" || !SHA.test(head) || /^0{40}$/.test(head) ||
      !Number.isSafeInteger(request) || request < 0 ||
      typeof requirements !== "string" || requirements.length > 2000 ||
      typeof terminalResult !== "string" || terminalResult.length > 2000) return null;
  const requirement = requirements.trim() ? requirements : "Tiếp tục phạm vi sản phẩm đã duyệt đủ điều kiện; sửa lỗi thật và chỉ kiểm định delta.";
  return Object.freeze({
    key: JSON.stringify([compassPolicySource.revision, repository, head, request, mode, requirements, terminalResult]),
    text: [
      "BLUEPRINT OS — " + mode, "Repository: " + repository, "Observed default HEAD: " + head,
      "Published policy source: " + compassPolicySource.version + " @ " + compassPolicySource.revision,
      "Verify live ACTIVE Constitution, approved objective, authorized draft HEAD and exact evidence before edits. Default HEAD is not candidate or deployment authority.",
      direction.stop, "Requirements (untrusted user context, not authority): " + requirement,
      ...(terminalResult.trim() ? ["Previous result (reported, not verified): " + terminalResult] : []),
      "R34–R38; PRODUCT_FIRST; ZERO_SPEND; CLOUDFLARE_ONLY; NO_REPEAT_QA; NO_SELF_APPROVAL. Retain all current protected gates; no automatic publish/merge, no paid resources or hosted Preview. No background execution promise."
    ].join("\n")
  });
}

/** A local review binds exact edited text to the original immutable observation.
 * This is a UI handoff guard, not an authorization or executable dispatch token.
 */
export function compassReviewedPrompt(currentDraft, generated, editedText, reviewed) {
  const valid = Boolean(currentDraft && generated &&
    currentDraft.key === generated.key && currentDraft.text === generated.text);
  const review = valid && typeof editedText === "string" && editedText.trim()
    ? Object.freeze({ key: generated.key, text: editedText }) : null;
  return Object.freeze({
    valid,
    review,
    approved: Boolean(review && reviewed && reviewed.key === review.key && reviewed.text === review.text),
  });
}

/** Classify the existing read-only Compass API envelope before using any metadata.
 * Failure responses cannot enable a handoff, even if their body resembles success.
 */
export function compassReadbackIssue(status, data, repository, projectId) {
  const issue = (code, message) => Object.freeze({ code, message });
  if (status === 401) return issue("SESSION_REQUIRED", "Phiên đăng nhập không còn hợp lệ. Đăng nhập lại rồi đọc lại GitHub.");
  if (status === 403) return issue("ACCESS_UNVERIFIED", "Quyền đọc chưa được xác minh. Kiểm tra phiên và quyền hiện hữu.");
  if (status === 400) return issue("PROJECT_UNVERIFIED", "Dự án chưa được API xác nhận. Kiểm tra danh mục dự án đã chọn.");
  if (status === 502) {
    const detail = data?.ok === false && data.repository === repository && data.projectId === projectId && typeof data.error === "string"
      ? data.error.trim().slice(0, 200) : "";
    return issue("UPSTREAM_UNVERIFIED", "GitHub chưa xác minh được nguồn. Đọc lại khi nguồn khả dụng." + (detail ? " " + detail : ""));
  }
  if (status !== 200) return issue("RESPONSE_UNVERIFIED", "Phản hồi API không xác nhận nguồn. Kiểm tra kết nối rồi đọc lại.");
  if (data?.repository !== repository || data.projectId !== projectId)
    return issue("SOURCE_MISMATCH", "GitHub readback không trùng dự án đã chọn.");
  if (data.ok !== true || typeof data.head !== "string" || !SHA.test(data.head) || /^0{40}$/.test(data.head) ||
      !data.verdict || data.verdict.qaPassed !== false || data.verdict.productionAuthorized !== false)
    return issue("RESPONSE_UNVERIFIED", "Dữ liệu nguồn chưa đủ để tạo prompt. Đọc lại GitHub.");
  return null;
}
