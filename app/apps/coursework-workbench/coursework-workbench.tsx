"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import styles from "./coursework-workbench.module.css";
import { COURSEWORK_IMPORT_BYTES, prepareCourseworkBackup, parseCourseworkBackupText, daysUntilDeadline, type Coursework, type CourseworkStage } from "./coursework-domain.mjs";
import { CourseworkConflict, readCoursework, writeCoursework, type Snapshot } from "./coursework-store";

type StageStatus = "todo" | "doing" | "evidence";
const workTypes = [
  { value: "coursework", label: "Курсовая работа · Bài tập lớn" },
  { value: "course-project", label: "Курсовой проект · Đồ án môn học" },
  { value: "rgr", label: "РГР · Bài tính / đồ họa" },
  { value: "homework", label: "Домашнее задание · Bài tập" },
  { value: "research", label: "НИР · Bài nghiên cứu môn học" },
] as const;
const steps = [
  { id: "brief", name: "Nhận và đọc đề bài gốc", output: "Đề bài, rubric, quy định giảng viên" },
  { id: "scope", name: "Phân tích yêu cầu và xác nhận phạm vi", output: "Input, output, giới hạn, tiêu chí nghiệm thu" },
  { id: "references", name: "Tìm và đối chiếu tài liệu", output: "Nguồn được xác minh, trích dẫn" },
  { id: "design", name: "Lập phương pháp, mô hình hoặc thuật toán", output: "Sơ đồ và giải thích lựa chọn" },
  { id: "implementation", name: "Làm bài / hiện thực mã nguồn, bản vẽ", output: "Tệp công việc có phiên bản" },
  { id: "tests", name: "Kiểm tra, mô phỏng, đối chứng", output: "Test, dữ liệu thật, kết quả và sai số" },
  { id: "report", name: "Viết báo cáo và kiểm tra định dạng", output: "Bản PDF/DOCX do người học kiểm tra" },
  { id: "submit", name: "Nộp bài / bảo vệ và lưu xác nhận", output: "Biên nhận hoặc nhận xét giảng viên" },
] as const;
const statuses: {value: StageStatus; label: string}[] = [
  { value: "todo", label: "Chưa làm" }, { value: "doing", label: "Đang làm" }, { value: "evidence", label: "Có minh chứng" },
];
function exportJson(data: Coursework[]) {
  const backup = prepareCourseworkBackup(data);
  if (!backup.restoreSupported) throw new Error("Coursework backup exceeds format limits");
  const url = URL.createObjectURL(new Blob([backup.json], {type:"application/json"}));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = "bauman-coursework-v1.json";
  document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function CourseworkWorkbench({ user }: { user: { email: string; displayName: string } }) {
  const storageKey = "application-management:coursework-workbench:v1:" + encodeURIComponent(user.email.trim().toLowerCase());
  return <CourseworkAccount key={storageKey} storageKey={storageKey} />;
}

function CourseworkAccount({ storageKey }: { storageKey: string }) {
  const [loaded, setLoaded] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [saving, setSaving] = useState(false);
  const [projects, setProjects] = useState<Coursework[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [notice, setNotice] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [draft, setDraft] = useState({title: "", subject: "", kind: "coursework", dueDate: ""});
  const lifetime = useRef<AbortController | null>(null);
  const snapshot = useRef<Snapshot | null>(null);
  const scheduled = useRef<Coursework[] | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const pendingWrites = useRef(0);
  const writeBlocked = useRef(false);
  const busy = useRef(false);

  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const signal = lifetime.current!.signal;
    readCoursework(storageKey).then(
      (stored) => {
        if (signal.aborted) return;
        snapshot.current = stored;
        scheduled.current = stored.projects;
        setProjects(stored.projects);
        setHasSnapshot(true);
        setLoaded(true);
      },
      () => {
        if (signal.aborted) return;
        writeBlocked.current = true;
        setStorageBlocked(true);
        setNotice("Không đọc được dữ liệu hiện có. Đã khóa ghi, bản cũ không bị thay đổi. Hãy tải lại trước khi thử khôi phục.");
        setLoaded(true);
      },
    );
  }, [storageKey]);

  useLayoutEffect(() => {
    if (!loaded || !snapshot.current || scheduled.current === projects || writeBlocked.current) return;
    scheduled.current = projects;
    const signal = lifetime.current!.signal;
    pendingWrites.current++;
    setSaving(true);
    writes.current = writes.current.then(async () => {
      try {
        if (signal.aborted || writeBlocked.current || !snapshot.current) return;
        snapshot.current = await writeCoursework(storageKey, snapshot.current, projects, signal);
      } catch (error) {
        if (signal.aborted) return;
        writeBlocked.current = true;
        setStorageBlocked(true);
        setNotice(error instanceof CourseworkConflict
          ? "Dữ liệu đã thay đổi ở tab khác. Bản đã lưu không bị ghi đè. Hãy xuất phần đang sửa trước khi tải lại."
          : "Không lưu được dữ liệu mới trên thiết bị. Bản đã lưu vẫn nguyên. Hãy xuất JSON trước khi tải lại.");
      } finally {
        if (--pendingWrites.current === 0 && !signal.aborted) setSaving(false);
      }
    });
  }, [loaded, projects, storageKey]);

  useEffect(() => {
    const protectPending = (event: BeforeUnloadEvent) => {
      if (!pendingWrites.current && !busy.current) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", protectPending);
    return () => window.removeEventListener("beforeunload", protectPending);
  }, []);

  function downloadBackup() {
    try { exportJson(projects); }
    catch { setNotice("Không tạo được bản sao lưu. Dữ liệu hiện tại không bị thay đổi."); }
  }
  const selected = useMemo(() => projects.find((p) => p.id === selectedId) ?? projects[0] ?? null, [projects, selectedId]);
  const next = selected ? steps.find((s) => selected.stages[s.id]?.status !== "evidence") : null;
  const completed = selected ? steps.filter((s) => selected.stages[s.id]?.status === "evidence").length : 0;
  function openNextAction() {
    setGuideOpen(true);
    const id = !selected ? "coursework-create" : next ? "coursework-stage-" + next.id : "coursework-submission-review";
    const target = document.getElementById(id);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    target?.focus({ preventScroll: true });
  }
  function addProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !snapshot.current) return;
    if (projects.length >= 100) { setNotice("Đã đạt giới hạn 100 bài tập trên thiết bị. Hãy sao lưu và lưu trữ bớt trước khi tạo mới."); return; }
    const title = draft.title.trim(), subject = draft.subject.trim();
    if (!title || !subject) { setNotice("Cần có tên bài và môn học."); return; }
    if (projects.some((p) => p.title.toLocaleLowerCase() === title.toLocaleLowerCase() && p.subject.toLocaleLowerCase() === subject.toLocaleLowerCase())) { setNotice("Bài cùng tên và môn đã tồn tại."); return; }
    const id = window.crypto?.randomUUID?.() ?? (Date.now().toString(36) + Math.random().toString(36).slice(2));
    const created: Coursework = { id, title, subject, kind: draft.kind, teacher: "", dueDate: draft.dueDate, requirements: "", notes: "", stages: {} };
    setProjects((old) => [...old, created]); setSelectedId(id); setDraft({title: "",subject: "",kind: "coursework",dueDate: ""}); setNotice("");
  }
  function updateProject(patch: Partial<Coursework>) {
    if (!selected || busy.current) return;
    setProjects((old) => old.map((p) => p.id === selected.id ? { ...p, ...patch } : p));
  }
  function updateStage(id: string, key: keyof CourseworkStage, value: string) {
    if (!selected) return;
    const prior = selected.stages[id] ?? {status: "todo", evidence: ""};
    if (key === "status" && value === "evidence" && !prior.evidence.trim()) { setNotice("Ghi minh chứng trước khi đánh dấu hoàn thành mốc."); return; }
    const patch = { ...prior, [key]: value };
    if (key === "evidence" && !value.trim() && patch.status === "evidence") patch.status = "doing";
    updateProject({ stages: { ...selected.stages, [id]: patch } });
  }
  function removeProject() {
    if (!selected || busy.current || !window.confirm("Xóa bài '" + selected.title + "' khỏi thiết bị này? Xuất sao lưu nếu cần.")) return;
    setProjects((old) => old.filter((p) => p.id !== selected.id)); setSelectedId(""); setNotice("");
  }
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file || busy.current || !snapshot.current) return;
    if (file.size > COURSEWORK_IMPORT_BYTES) {
      setNotice("Tệp vượt giới hạn đọc bản sao lưu v1; hãy giữ tệp gốc. Dữ liệu hiện tại không bị thay đổi.");
      return;
    }
    const signal = lifetime.current!.signal;
    busy.current = true;
    setRestoring(true);
    setNotice("");
    try {
      await writes.current;
      if (signal.aborted || !snapshot.current) return;
      if (writeBlocked.current) {
        setNotice("Đã khóa ghi. Hãy xuất phần đang sửa và tải lại trước khi khôi phục.");
        return;
      }
      const previous = snapshot.current;
      const parsed = parseCourseworkBackupText(await file.text());
      if (signal.aborted) return;
      if (parsed.status !== "OK") {
        setNotice("Tệp vượt giới hạn hoặc không đúng cấu trúc Coursework Workbench v1. Dữ liệu hiện tại không bị thay đổi.");
        return;
      }
      if (!window.confirm("Thay thế toàn bộ danh sách bài tập trên thiết bị bằng bản sao lưu?")) return;
      signal.throwIfAborted();
      try {
        snapshot.current = await writeCoursework(storageKey, previous, parsed.projects, signal);
      } catch (error) {
        if (!signal.aborted) {
          const conflict = error instanceof CourseworkConflict;
          if (conflict) { writeBlocked.current = true; setStorageBlocked(true); }
          setNotice(conflict
            ? "Dữ liệu đã thay đổi ở tab khác. Không ghi đè bản đã lưu. Hãy tải lại rồi thử lại."
            : "Không lưu được bản khôi phục trên thiết bị. Bản đã lưu vẫn nguyên; hãy giữ tệp gốc.");
        }
        return;
      }
      if (signal.aborted) return;
      scheduled.current = parsed.projects;
      setProjects(parsed.projects);
      setSelectedId("");
      setNotice("Đã lưu bản khôi phục trên thiết bị. Không có đồng bộ server.");
    } catch {
      if (!signal.aborted) setNotice("Không đọc được tệp sao lưu. Dữ liệu hiện tại không bị thay đổi.");
    } finally {
      if (!signal.aborted) { busy.current = false; setRestoring(false); }
    }
  }
  const daysLeft = selected ? daysUntilDeadline(selected.dueDate) : null;
  if (!loaded) return <main className={styles.shell} role="status">Đang tải bài tập của tài khoản hiện tại…</main>;
  return <main className={styles.shell}>
    <nav className={styles.nav} aria-label="Academic navigation"><Link href="/">← Application Management</Link><Link href="/tools/study-plan">Kế hoạch học</Link><Link href="/tools/thesis-planner">Thesis Planner</Link></nav>
    <header className={styles.hero}><span className={styles.tag}>ỨNG DỤNG RIÊNG · LOCAL-FIRST · P0</span><h1>Coursework Workbench · Курсовая работа</h1><p>Quản lý bài tập lớn, đồ án và báo cáo theo từng môn; mỗi bài có tiến độ, hạn nộp và minh chứng riêng. Chưa tạo lõi học thuật dùng chung.</p></header>
    <section className={styles.guidePanel} aria-label="Hướng dẫn công việc tiếp theo">
      <div><strong>HƯỚNG DẪN / NEXT ACTION</strong>
        <p>{!selected ? "Chưa có bài tập — tạo hồ sơ theo môn học trước." : next ? selected.subject + " · " + next.name : "Đã ghi minh chứng cho toàn bộ mốc — đối chiếu kết quả nộp với giảng viên."}</p>
        <span className={styles.note}>{!selected ? "Đầu ra: tên môn, tên bài, hạn nộp nếu đã biết" : next ? "Đầu ra: " + next.output : "Không tự cấp PASS hay xác nhận chấm điểm"}</span>
      </div>
      <button type="button" className={styles.guideButton} aria-controls="coursework-guide-details" aria-expanded={guideOpen} onClick={openNextAction}>HƯỚNG DẪN / MỞ VIỆC TIẾP THEO</button>
      {guideOpen ? <p id="coursework-guide-details" role="status" className={styles.guideDetails}>{!selected ? "1. Điền tên bài và môn học. 2. Chọn loại bài, hạn nộp. 3. Tạo hồ sơ và nhập yêu cầu từ đề bài gốc." : next ? "1. Đọc lại yêu cầu gốc và rubric. 2. Hoàn thành bước đang mở, lưu kết quả thật. 3. Ghi tham chiếu minh chứng và đánh dấu tiến độ sau khi tự kiểm tra." : "Đối chiếu biên nhận nộp và phản hồi của giảng viên. Checklist không thay thế nghiệm thu."} Không tự viết bài, không tự tạo minh chứng hay gửi hồ sơ.</p> : null}
    </section>
    <div className={styles.layout}>
      <aside>
        <section className={styles.panel}><h2>Danh sách bài tập · {projects.length}</h2>
          {projects.length ? projects.map((project) => {
            const total = steps.filter((s) => project.stages[s.id]?.status === "evidence").length;
            return <button type="button" key={project.id} className={styles.project + (project.id === selected?.id ? " " + styles.active : "")} onClick={() => setSelectedId(project.id)}><strong>{project.title.trim() || "Chưa đặt tên bài"}</strong><span>{project.subject.trim() || "Chưa có môn học"} · {total}/{steps.length} mốc · {project.dueDate || "Chưa có hạn"}</span></button>;
          }) : <p className={styles.note}>Chưa có bài tập. Tạo bài đầu tiên bên dưới.</p>}
        </section>
        <section className={styles.panel} id="coursework-create" tabIndex={-1}><h2>Tạo bài tập mới</h2><form className={styles.form} onSubmit={addProject}>
          <label><span className={styles.label}>Tên bài tập *</span><input className={styles.field} required maxLength={300} value={draft.title} onChange={(e) => setDraft((old) => ({...old,title:e.target.value}))} placeholder="Ví dụ: Đồ án hệ thống thông tin" /></label>
          <label><span className={styles.label}>Môn học / Дисциплина *</span><input className={styles.field} required maxLength={300} value={draft.subject} onChange={(e) => setDraft((old) => ({...old,subject:e.target.value}))}/></label>
          <label><span className={styles.label}>Loại bài</span><select className={styles.select} value={draft.kind} onChange={(e) => setDraft((old) => ({...old,kind:e.target.value}))}>{workTypes.map((t) => <option value={t.value} key={t.value}>{t.label}</option>)}</select></label>
          <label><span className={styles.label}>Hạn nộp</span><input className={styles.field} type="date" value={draft.dueDate} onChange={(e) => setDraft((old) => ({...old,dueDate:e.target.value}))}/></label>
          <button className={styles.button} type="submit">+ Tạo bài tập</button>
        </form></section>
        <section className={styles.panel}><h2>Sao lưu riêng biệt</h2><p className={styles.note}>Dữ liệu cục bộ không mã hóa và không đồng bộ giữa thiết bị. Không lưu bí mật trong ghi chú. Xuất JSON để chuyển máy; nhập JSON thay thế danh sách hiện tại.</p><div className={styles.actions}><button className={styles.button} type="button" onClick={downloadBackup} disabled={!hasSnapshot || restoring}>Xuất JSON</button><label className={styles.button + " " + styles.secondary + " " + styles.uploadLabel}>Nhập JSON<input className={styles.uploadInput} type="file" disabled={!hasSnapshot || storageBlocked || restoring} aria-label="Chọn tệp JSON để khôi phục bài tập lớn" accept=".json,application/json" onChange={importFile}/></label></div></section>
      </aside>
      <div>
        {!selected ? <section className={styles.panel}><div className={styles.empty}>Chọn hoặc tạo bài tập để mở workspace riêng của môn học.</div></section> : <>
          <section className={styles.panel}><div className={styles.actions} style={{justifyContent:"space-between",alignItems:"center"}}><h2 style={{margin:0}}>Hồ sơ bài tập</h2><button type="button" className={styles.button + " " + styles.danger} onClick={removeProject}>Xóa bài này</button></div>
            <div className={styles.details} style={{marginTop:14}}>
              {([["title","Tên bài"],["subject","Môn học"],["teacher","Giảng viên"]] as const).map(([key,label]) => <label key={key}><span className={styles.label}>{label}</span><input className={styles.field} maxLength={300} value={selected[key]} onChange={(e) => updateProject({[key]:e.target.value})}/></label>)}
              <label><span className={styles.label}>Loại bài</span><select className={styles.select} value={selected.kind} onChange={(e) => updateProject({kind:e.target.value})}>{workTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
              <label><span className={styles.label}>Hạn nộp</span><input className={styles.field} type="date" value={selected.dueDate} onChange={(e) => updateProject({dueDate:e.target.value})}/></label>
              <label className={styles.wide}><span className={styles.label}>Đề bài, rubric và yêu cầu giảng viên</span><textarea className={styles.area} value={selected.requirements} maxLength={12000} onChange={(e) => updateProject({requirements:e.target.value})}/></label>
              <label className={styles.wide}><span className={styles.label}>Ghi chú, câu hỏi cần hỏi giảng viên</span><textarea className={styles.area} value={selected.notes} maxLength={12000} onChange={(e) => updateProject({notes:e.target.value})}/></label>
            </div>
          </section>
          <section className={styles.panel}><h2>Tiến độ & NEXT ACTION</h2><div className={styles.metric}><span>Mốc có minh chứng</span><strong>{completed}/{steps.length} · {Math.round(completed / steps.length * 100)}%</strong></div><div className={styles.metric}><span>Hạn nộp</span><strong>{daysLeft === null ? "Chưa thiết lập" : daysLeft < 0 ? "Đã quá " + Math.abs(daysLeft) + " ngày" : daysLeft === 0 ? "Hôm nay" : "Còn " + daysLeft + " ngày"}</strong></div><div className={styles.next}><strong>Việc nên làm tiếp</strong><p>{next ? next.name : "Đã ghi minh chứng toàn bộ mốc. Vẫn cần giảng viên nghiệm thu."}</p><span className={styles.note}>{next ? "Đầu ra: " + next.output : "Không có phê duyệt tự động"}</span></div></section>
          <section className={styles.panel}><h2>Checklist theo từng bài · Этапы работы</h2>
            {steps.map((step) => { const stage = selected.stages[step.id] ?? {status:"todo",evidence:""}; return <article key={step.id} className={styles.stage} id={"coursework-stage-" + step.id} tabIndex={-1}>
              <div className={styles.actions} style={{justifyContent:"space-between"}}><strong>{step.name}</strong><span className={styles.status}>{stage.status === "evidence" ? "● Có minh chứng" : stage.status === "doing" ? "◐ Đang làm" : "○ Chưa làm"}</span></div><p className={styles.note}>Đầu ra: {step.output}</p>
              <div className={styles.stageGrid}><label><span className={styles.label}>Trạng thái</span><select className={styles.select} value={stage.status} onChange={(e) => updateStage(step.id,"status",e.target.value)}>{statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
              <label><span className={styles.label}>Minh chứng: file, đường dẫn, DOI, kết quả</span><input className={styles.field} maxLength={8000} value={stage.evidence} onChange={(e) => updateStage(step.id,"evidence",e.target.value)}/></label></div>
            </article>; })}
          </section>
        </>}
        <section className={styles.panel} id="coursework-submission-review" tabIndex={-1}><p className={styles.alert}>Đây là công cụ theo dõi công việc. “Có minh chứng” do bạn tự ghi, không chứng minh rằng bài đã đúng, đủ nguồn hoặc được giảng viên chấm đạt. Đối chiếu mẫu từng môn và quy tắc AI trực tiếp với giảng viên.</p>{restoring ? <p className={styles.note} role="status">Đang khôi phục…</p> : null}{notice ? <p className={styles.note} role="status">{notice}</p> : null}<p className={styles.note}>Trạng thái lưu: {storageBlocked ? "Đã khóa ghi — hãy sao lưu JSON" : saving ? "Đang lưu…" : "Lưu cục bộ trên thiết bị"} · Không upload file · Không tạo tài khoản/billing/hạ tầng mới.</p></section>
      </div>
    </div>
  </main>;
}
