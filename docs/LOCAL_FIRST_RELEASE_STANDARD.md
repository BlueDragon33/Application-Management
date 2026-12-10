# Local-first release standard

## Mục tiêu

## Constitution 1.5 · Operational Sovereignty

Repository policy declaration: `blueprint-os:universal-century-grade@1.5.0`.

Published policy source: [`6898ec66688452a68213c8be092dcaa130557018`](https://github.com/BlueDragon33/Software-Blueprint-Hub/blob/6898ec66688452a68213c8be092dcaa130557018/docs/UNIVERSAL-CONSTITUTION.md). This Draft source migration is not canonical adoption, an authenticated ACTIVE readback, Quality Gate acceptance, or publication authority. Existing historical 1.3 evidence remains bound to its original revision.

Machine-readable dependency budget:

`docs/DEPENDENCY_BUDGET.json`

Application Management must preserve these rules:

- local control-plane operation is the baseline when the required client runtime is locally available;
- Cloudflare is the designated target for new authorized publication; existing ChatGPT Sites remain legacy compatibility only until a separately authorized migration preserves identity, data, traffic and rollback; neither hosting adapter is a canonical owner;
- client domain data remains in each client repository/runtime; Central owns only management policy/device-role/audit state;
- Google Drive may be used only for optional sanitized/encrypted backup or export;
- Google Sheets may be used only for low-risk reporting/catalog projections;
- Google Apps Script may be used only as a replaceable lightweight coordination bridge;
- private keys, bearer/session tokens, raw bridge secrets and canonical device-approval state must never be stored in Drive/Sheets;
- Health_Care health records, GrowUP child records and raw KD-MID passport/visa data must never be projected into Sheets by default;
- failure of an optional provider must disable only that optional capability, not the local management core;
- recurring paid hosting remains optional unless a specific capability gap is documented and explicitly approved.


Giảm vòng lặp tốn quota/credit bằng cách tách ba môi trường rõ ràng:

1. **GitHub** = nguồn mã chuẩn.
2. **Local PC** = nơi review giao diện, chạy full-stack local và sửa lỗi nhanh.
3. **Hosted production** (Cloudflare for new authorized releases) = only after applicable local/isolated QA, exact artifact/revision, rollback and explicit separate release authority. Existing hosted traffic is not changed by this policy declaration.

Không publish chỉ để xem CSS/UI đã đổi hay chưa.

## Quy trình bắt buộc

### A. Phát triển

- Tạo branch trên GitHub.
- Sửa code.
- Chạy test/CI.
- Chỉ merge `main` khi gate đúng SHA đã đạt và có quyền merge riêng. Không tự chuyển quy trình phát hành main-first sang publish-before-merge; chỉ dùng thứ tự được workflow hiện hữu cho phép.

### B. Review local trên Windows

Trên checkout riêng của ứng viên đúng SHA, không cần merge để kiểm tra:

1. Mở GitHub Desktop.
2. Chọn `BlueDragon33/Application-Management`.
3. Fetch và checkout nhánh ứng viên; đối chiếu exact HEAD, giữ worktree sạch.
4. Nhấp đúp `RUN_LOCAL.bat`.
5. Trình duyệt mở `http://127.0.0.1:3000`.
6. Review UI và logic local.
7. Nếu chưa đạt: chụp màn hình local → sửa tiếp qua GitHub. Không publish hosted Site.

`RUN_LOCAL.bat` tự:

- cài dependency bằng `npm ci` nếu máy chưa có `node_modules`;
- tạo `.dev.vars` local-only từ `.dev.vars.example` nếu chưa có;
- apply D1 migrations vào **D1 local**;
- chạy Vite + Cloudflare Workers runtime ở localhost;
- mở trình duyệt.

## Local auth

ChatGPT Sites production vẫn dùng các header `oai-authenticated-user-*`.

Local PC không có các header đó. Vì vậy code có một local identity bridge với các rào chắn:

- phải có `LOCAL_DEV_AUTH=1`;
- request host bắt buộc là `localhost`, `127.0.0.1` hoặc `[::1]`;
- local identity nằm trong `.dev.vars`, file này không được commit;
- production request không thể dùng local fallback chỉ bằng cách thiếu ChatGPT header.

Không được mở rộng local auth sang LAN IP hoặc hostname public.

## D1 local

`wrangler.local.jsonc` dùng cùng schema/binding name `DB` nhưng `--local` làm việc với D1 mô phỏng riêng trên máy.

Dữ liệu local không phải dữ liệu production. Không thêm `remote: true` vào local config.

## Full-stack local nhiều app

Quy ước port đề xuất:

- Application Management: `127.0.0.1:3000`
- Health_Care: `127.0.0.1:3001`
- RU_LIFE: `127.0.0.1:3002`
- Bauman: `127.0.0.1:3003`
- Bơi Ếch: `127.0.0.1:3004`

Mỗi app vẫn chạy runtime/database riêng. Application Management chỉ gọi client qua base URL + app-scoped local secret tương ứng.

Không chia sẻ database giữa các app chỉ vì đang chạy local.

## Gate trước khi publish

Chỉ publish khi tất cả điều kiện áp dụng dưới đây đều đạt:

1. GitHub CI xanh.
2. `npm test` local xanh.
3. UI/logic local được review đạt.
4. Hosted settings/secrets đã được xác minh cho đúng môi trường.
5. Exact artifact/revision, rollback, scoped Owner publication decision, and applicable protected gates are verified separately. User acceptance after deployment and separate main merge authority remain distinct.

Sau publish chỉ chạy smoke test production, không dùng production như môi trường thiết kế.

## Cloudflare track — R34 / R37

Cloudflare is the designated new release target; it does not change client ownership. Use existing authorized local, offline or isolated zero-cost CI for engineering and mandatory runtime/security/data tests. A hosted Preview is not required merely to inspect UI or satisfy engineering QA. Existing Preview and legacy deployment routes remain unchanged until a separately authorized migration verifies equivalent controls and rollback; do not delete data, secrets, deployments or alter traffic implicitly.

Before a new production release, verify exact artifact/revision, current scoped authority, applicable gates, authenticated Cloudflare Access/identity boundaries, D1 isolation, client bridge behavior and rollback. Existing protected release order remains in force. If hosted Preview is separately authorized and genuinely required, preserve Access, isolated D1 and existing expiry/rollback safeguards. No new paid resource or provider. Never use `LOCAL_DEV_AUTH` on Cloudflare. Do not equate this document or a source check with canonical adoption.

## Credit/quota principle

- Local execution, local browser review, GitHub Desktop pull và test trên PC không cần Work chạy hộ.
- Work/Codex chỉ nên dùng khi thật sự cần môi trường hosted/computer-use/publish.
- Mọi thay đổi có thể review bằng localhost phải hoàn tất trước khi gọi Work.
