"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import styles from "./blueprint-compass.module.css";
import BlueprintNeuralOverview from "./blueprint-neural-overview";
import HubGraphContractAdmission from "./hub-graph-contract-admission";
import { filterCompassProjects, compassPolicySource, compassDirectionOptions, compassPromptDraft, compassReviewedPrompt, compassReadbackIssue, type CompassDirection, type CompassPrompt } from "../../blueprint-compass-core.mjs";

type Project = { id: string; name: string; repository: string; group: string; state: string; summary: string };
type Row = { number: number; title: string; url: string; draft: boolean; headSha: string | null; labels: string[] };
type Verdict = { status: string; title: string; description: string; nextStep: string; qaPassed: false; productionAuthorized: false };
type Snapshot = { ok: boolean; repository: string; projectId?: string; failureCode?: string; checkedAt?: string; head?: string | null; branch?: string; pullRequests?: Row[]; issues?: Row[]; verdict: Verdict; error?: string; limitations?: string; evidenceClass?: string; canonicalGateVerified?: false; humanReviewVerified?: false };

export default function BlueprintCompass({ projects }: { projects: Project[] }) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [direction, setDirection] = useState<CompassDirection>("FINISH_PRODUCT");
  const selectedDirection = compassDirectionOptions.find(option => option.id === direction)!;
  const [requirements, setRequirements] = useState("");
  const [terminalResult, setTerminalResult] = useState("");
  const [generated, setGenerated] = useState<ReturnType<typeof compassPromptDraft>>(null);
  const [editedPrompt, setEditedPrompt] = useState("");
  const [reviewedPrompt, setReviewedPrompt] = useState<CompassPrompt | null>(null);
  const invalidatePrompt = () => { setGenerated(null); setEditedPrompt(""); setReviewedPrompt(null); };
  const [selection, setSelection] = useState({ id: projects.find(project => project.id === "software-blueprint-hub")?.id ?? projects[0]?.id ?? "", request: 0 });
  const { id: selected, request: requested } = selection;
  const setSelected = (id: string) => { if (id !== selected) { invalidatePrompt(); setRequirements(""); setTerminalResult(""); } setSelection(current => current.id === id ? current : { id, request: current.request + 1 }); };
  const refresh = () => { invalidatePrompt(); setSelection(current => ({ ...current, request: current.request + 1 })); };
  const [loaded, setLoaded] = useState<{ request: number; snapshot: Snapshot } | null>(null);
  const [unmanaged, setUnmanaged] = useState<Array<{ name: string; repository: string; url: string }>>([]);
  const [catalogStatus, setCatalogStatus] = useState("Đang đối chiếu danh mục công khai…");
  const entry = projects.find(project => project.id === selected);
  const repository = entry?.repository;
  // Derive pending state synchronously from the request identity. Never flash stale evidence.
  const snapshot = loaded && loaded.request === requested && loaded.snapshot.repository === repository ? loaded.snapshot : null;
  const loading = Boolean(entry && !snapshot);
  const observedHead = snapshot?.ok && typeof snapshot.head === "string" && /^[0-9a-f]{40}$/.test(snapshot.head)
    ? snapshot.head : null;
  const currentDraft = entry && observedHead ? compassPromptDraft({
    repository: entry.repository, head: observedHead, request: requested,
    mode: direction, requirements, terminalResult,
  }) : null;
  const reviewState = compassReviewedPrompt(currentDraft, generated, editedPrompt, reviewedPrompt);
  const directionPrompt = reviewState.valid ? generated : null;
  const promptReviewed = reviewState.approved;
  const visible = useMemo(() => filterCompassProjects(projects, query), [projects, query]);
  const matchingProjectIds = query.trim() ? visible.map(project => project.id) : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/projects/repositories", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Catalog GitHub chưa khả dụng");
        const data = await response.json() as { ok?: boolean; unmanaged?: Array<{ name: string; repository: string; url: string }> };
        if (!data.ok || !Array.isArray(data.unmanaged)) throw new Error("Catalog GitHub không xác minh được");
        setUnmanaged(data.unmanaged.filter(repo => /^BlueDragon33\/[A-Za-z0-9_.-]+$/.test(repo.repository)));
        setCatalogStatus("Đã đối chiếu danh mục public; repository private chưa được xác minh.");
      })
      .catch(() => { if (!controller.signal.aborted) setCatalogStatus("Không thể xác minh các repository chưa đăng ký."); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selected || !repository) return;
    const controller = new AbortController();
    const fail = (failureCode: string, error: string) => {
      if (controller.signal.aborted) return;
      setLoaded({ request: requested, snapshot: { ok: false, repository, projectId: selected, failureCode, error, verdict: {
        status: "UNVERIFIED", title: "Chưa xác minh", description: "Không có bằng chứng GitHub.",
        nextStep: error, qaPassed: false, productionAuthorized: false,
      }}});
    };
    void fetch(`/api/tools/blueprint-compass?id=${encodeURIComponent(selected)}`,
      { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json().catch(() => null) as Snapshot | null;
        if (controller.signal.aborted) return;
        const issue = compassReadbackIssue(response.status, data, repository, selected);
        if (issue) { fail(issue.code, issue.message); return; }
        if (!data) { fail("RESPONSE_UNVERIFIED", "Không đọc được dữ liệu API."); return; }
        setLoaded({ request: requested, snapshot: data });
      })
      .catch(() => fail("NETWORK_UNVERIFIED", "Không thể kết nối API. Kiểm tra kết nối rồi đọc lại GitHub."));
    return () => controller.abort();
  }, [selected, requested, repository]);

  return <main className={styles.shell}>
    <header className={styles.header}>
      <div><small>APPLICATION MANAGEMENT · TOOL NỘI BỘ · READ-ONLY</small><h1>Blueprint OS · Neural Command Center</h1>
        <p>Điểm truy cập kỹ thuật toàn hệ sinh thái. Đây là bản Tool đọc metadata GitHub và danh mục thật; Hiến pháp, WorkPackage và QualityGate vẫn thuộc Hub.</p></div>
      <div className={styles.actions}>
        <button type="button" className={styles.guideButton} aria-expanded={guideOpen}
          aria-controls="blueprint-tool-guide" onClick={() => setGuideOpen(open => !open)}>
          {guideOpen ? "Ẩn Hướng dẫn" : "❔ Hướng dẫn"}
        </button>
        <Link href="/">Quản trị Ứng dụng</Link><Link href="/projects">Danh mục dự án</Link>
        <a href="https://github.com/BlueDragon33/Software-Blueprint-Hub" target="_blank" rel="noopener noreferrer">Mở nguồn Blueprint Hub</a>
      </div>
    </header>
    <section id="blueprint-tool-guide" className={styles.guidePanel} hidden={!guideOpen} role="region" aria-labelledby="blueprint-tool-guide-heading">
      <h2 id="blueprint-tool-guide-heading">Hướng dẫn theo Hiến pháp Blueprint OS</h2>
      <p>Chế độ hiện tại: <strong>đọc nguồn và đề xuất bước tiếp</strong>. Phần mềm không tự chạy Agent, duyệt QA, thay đổi dữ liệu dự án, merge hoặc phát hành.</p>
      <ol className={styles.guideSteps}>
        <li><strong>1 · Chọn dự án</strong> Xem bản đồ phân loại L0/L1, tìm repository trong danh sách, mở một dự án.</li>
        <li><strong>2 · Đối chiếu nguồn</strong> Nhấn “Đọc lại GitHub”, kiểm tra default HEAD, PR HEAD riêng và thời điểm quan sát. Không xem nhãn Issue là kết luận đã được kiểm chứng.</li>
        <li><strong>3 · Xem nhiệm vụ</strong> Mở PR/Issue liên quan rồi đối chiếu WorkPackage, QualityGate và Evidence tại Hub. Kiểm tra riêng cổng contract Graph: metadata-only không đồng nghĩa đã kết nối Graph. Nếu nguồn lỗi, giữ UNVERIFIED.</li>
        <li><strong>4 · Tiếp tục an toàn</strong> Chỉ đề xuất Next Action trong phạm vi quyền thật; chưa có backend runner đã xác minh nên không coi nút điều hướng là lệnh thực thi.</li>
      </ol>
      <p><strong>Nguyên tắc:</strong> tách dữ liệu đề xuất, quan sát và QA thực; không nhân bản ledger. Mọi quyền reviewer, phê chuẩn Constitution và Production giữ nguyên human gates. Khi đóng trang, Tool không tiếp tục chạy công việc.</p>
      <a href="https://github.com/BlueDragon33/Software-Blueprint-Hub/blob/main/docs/UNIVERSAL-CONSTITUTION.md" target="_blank" rel="noopener noreferrer">Đọc Hiến pháp ACTIVE tại nguồn chính GitHub</a>
    </section>
    <div className={styles.neuralSearch}>
      <label htmlFor="compass-search">Tìm dự án</label>
      <input id="compass-search" type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Tên hoặc repository" />
      <span role="status">{visible.length}/{projects.length} dự án trong danh mục{query.trim() ? " khớp tìm kiếm" : ""}</span>
    </div>
    <BlueprintNeuralOverview projects={projects} selectedProjectId={selected} onSelectProject={setSelected} matchingProjectIds={matchingProjectIds}/>
    {entry?.id === "software-blueprint-hub" ? <HubGraphContractAdmission/> : null}
    <section className={styles.layout}>
      <aside className={styles.side} aria-label="Chọn dự án">
        <p>Danh sách dự án · dùng ô tìm kiếm ở trên bản đồ.</p>
        <div className={styles.list}>{visible.map(project => <button type="button" key={project.id} data-selected={selected===project.id} onClick={() => setSelected(project.id)}><strong>{project.name}</strong><small>{project.repository}</small></button>)}</div>
        {!visible.length ? <p>Không tìm thấy trong registry. Dự án mới phải được đưa vào danh mục canonical trước khi sử dụng.</p> : null}
        <section className={styles.discovered}>
          <h3>Repository chưa được quản trị ({unmanaged.length})</h3>
          <p>{catalogStatus}</p>
          {unmanaged.slice(0, 25).map(repo => <a key={repo.repository} href={`https://github.com/${repo.repository}`} target="_blank" rel="noreferrer">{repo.name || repo.repository} · Cần đăng ký</a>)}
        </section>
      </aside>
      <section id="compass-project-detail" className={styles.body} aria-live="polite">
        {entry ? <><div className={styles.topline}><div><small>PROJECT · {entry.group}</small><h2>{entry.name}</h2><code>{entry.repository}</code></div><button type="button" onClick={refresh} disabled={loading}>{loading ? "Đang đối chiếu…" : "↻ Đọc lại GitHub"}</button></div>
          <p className={styles.summary}>{entry.summary}</p>
          <div className={styles.status}><span>Trạng thái registry: <strong>{entry.state}</strong></span><span>Default branch HEAD: <code>{snapshot?.ok && snapshot.head ? snapshot.head : "UNVERIFIED"}</code></span><span>Nguồn QA: <strong>{snapshot?.evidenceClass ?? "UNVERIFIED"}</strong></span><span>Đối chiếu: <strong>{snapshot?.checkedAt ? new Date(snapshot.checkedAt).toLocaleString("vi-VN") : "UNVERIFIED"}</strong></span></div>
          {snapshot?.verdict ? <article className={styles.verdict} data-status={snapshot.verdict.status}><small>GỢI Ý XỬ LÝ · KHÔNG PHẢI QA APPROVAL</small><h3>{snapshot.verdict.title}</h3><p>{snapshot.verdict.description}</p><strong>Hướng xử lý tiếp</strong><p>{snapshot.verdict.nextStep}</p></article> : <p>Đang xác minh bằng chứng GitHub…</p>}
          {snapshot?.error ? <div role="alert" className={styles.warning}>{snapshot.failureCode ?? "UNVERIFIED"} · {snapshot.error} Không được suy ra PASS.</div> : null}
          <section className={styles.directionPanel} aria-labelledby="compass-direction-heading">
            <h3 id="compass-direction-heading">Định hướng thực hiện</h3>
            <p>Nguồn Hiến pháp {compassPolicySource.version} đã công bố · R34–R38. ACTIVE runtime phải được đối chiếu tại Hub. <a href={`https://github.com/BlueDragon33/Software-Blueprint-Hub/blob/${compassPolicySource.revision}/docs/UNIVERSAL-CONSTITUTION.md`} target="_blank" rel="noopener noreferrer">Đọc nguồn đã ghim</a></p>
            <div className={styles.directionButtons} role="group" aria-label="Chọn định hướng">
              {compassDirectionOptions.slice(0, 3).map(option => <button type="button" key={option.id} aria-pressed={direction === option.id} onClick={() => { if (direction !== option.id) invalidatePrompt(); setDirection(option.id); }}>{option.label}</button>)}
            </div>
            <details><summary>Chế độ tương thích</summary><div className={styles.directionButtons} role="group" aria-label="Chế độ tương thích">
              {compassDirectionOptions.slice(3).map(option => <button type="button" key={option.id} aria-pressed={direction === option.id} onClick={() => { if (direction !== option.id) invalidatePrompt(); setDirection(option.id); }}>{option.label}</button>)}
            </div></details>
            <p role="status">{selectedDirection.stop}</p>
            <label htmlFor="compass-requirements">Yêu cầu bổ sung (tùy chọn)</label>
            <textarea id="compass-requirements" rows={3} maxLength={2000} value={requirements} onChange={event => { invalidatePrompt(); setRequirements(event.target.value); }} placeholder="Mục tiêu, thay đổi, giới hạn và bằng chứng nghiệm thu"/>
            <p>Yêu cầu mặc định khi để trống: Tiếp tục phạm vi sản phẩm đã duyệt đủ điều kiện; sửa lỗi thật và chỉ kiểm định delta.</p>
            <label htmlFor="compass-terminal-result">Kết quả lượt trước (tùy chọn, chưa xác minh)</label>
            <textarea id="compass-terminal-result" rows={2} maxLength={2000} value={terminalResult} onChange={event => { invalidatePrompt(); setTerminalResult(event.target.value); }}/>
            <button type="button" className={styles.directionSelect} disabled={!currentDraft} onClick={() => { setReviewedPrompt(null); setGenerated(currentDraft); setEditedPrompt(currentDraft?.text ?? ""); }}>Tạo prompt tiếp theo</button>
            {directionPrompt ? <><label htmlFor="compass-direction-prompt">Prompt bàn giao · có thể chỉnh sửa, không tự thực thi</label>
              <p>Ngữ cảnh nguồn đã ghim: {entry.repository} · <code>{observedHead}</code>. Chỉnh sửa chỉ thay đổi nội dung bàn giao, không thay đổi nguồn hoặc quyền.</p>
              <textarea id="compass-direction-prompt" rows={8} value={editedPrompt} onChange={event => { setReviewedPrompt(null); setEditedPrompt(event.target.value); }}/>
            </> : <p>{currentDraft ? "Tạo prompt để xem và duyệt nội dung hiện tại." : "UNVERIFIED — cần đọc lại GitHub trước khi tạo prompt có nguồn."}</p>}
            <div className={styles.directionButtons}>
              <button type="button" disabled={!reviewState.review} aria-pressed={promptReviewed} onClick={() => { if (reviewState.review) setReviewedPrompt(reviewState.review); }}>Duyệt prompt</button>
              <button type="button" disabled={!promptReviewed} onClick={() => { if (!promptReviewed) return; const field = document.getElementById("compass-direction-prompt"); if (field instanceof HTMLTextAreaElement && field.value === reviewState.review?.text) { field.focus(); field.select(); } }}>Chọn nội dung để sao chép</button>
            </div>
            <p>Chỉ duyệt nội dung bàn giao tại máy này, không cấp quyền Agent, nghiệm thu hoặc Publish. Không có transport tự thực thi; sao chép vào phiên làm việc được phép.</p>
          </section>
          <div className={styles.columns}><section><h3>Pull Requests mở (tối đa 20)</h3>{snapshot?.pullRequests?.map(pr=><a key={pr.number} href={pr.url} target="_blank" rel="noopener noreferrer">#{pr.number} {pr.title}{pr.draft ? " · Draft" : ""} · HEAD {pr.headSha?.slice(0, 12) ?? "UNVERIFIED"}</a>)}{snapshot?.ok && !snapshot.pullRequests?.length ? <p>Chưa thấy PR mở trong trang dữ liệu đã tải.</p> : null}</section><section><h3>Issues mở (tối đa 20)</h3>{snapshot?.issues?.map(issue=><a key={issue.number} href={issue.url} target="_blank" rel="noopener noreferrer">#{issue.number} {issue.title}</a>)}{snapshot?.ok && !snapshot.issues?.length ? <p>Chưa thấy Issue mở trong trang dữ liệu đã tải.</p> : null}</section></div>
          <footer className={styles.footer}><a href={`https://github.com/${entry.repository}`} target="_blank" rel="noopener noreferrer">Mở repository GitHub</a><p>{snapshot?.checkedAt ? `Đọc lại lúc ${new Date(snapshot.checkedAt).toLocaleString("vi-VN")}. ` : ""}{snapshot?.limitations ?? "Chỉ đọc. Không tự tạo WorkPackage, tự chạy CI, phê duyệt, merge hoặc deploy."}</p></footer>
        </> : <p>Chưa đăng ký dự án.</p>}
      </section>
    </section>
  </main>;
}
