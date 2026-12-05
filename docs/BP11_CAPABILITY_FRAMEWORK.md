# BP-11 — Cây năng lực quản trị ứng dụng (framework v1)

**Status: PROPOSED_FRAMEWORK / NOT A CANONICAL CAPABILITY RATING.**

Phạm vi: phát triển năng lực BP-11, không phải cây dự án, cây thiết bị, registry runtime, WorkPackage mới, gate, hệ thống Training riêng hay điều phối viên thứ hai. Hồ sơ thực thi vẫn ở ledger PR414 #7145103426; thay đổi năng lực chỉ ghi bằng chứng vật chất tại hồ sơ hiện hữu. Các ID C1–C7 bên dưới là định danh mô tả nội bộ tài liệu, không phải ID canonical. Không gán danh tính người chịu trách nhiệm từ Git author.

## Gốc và thân

- Gốc pháp lý hiện hành: Constitution 1.5.0, Hub source `6898ec66688452a68213c8be092dcaa130557018`; Owner-confirmed ACTIVE, chưa có fresh authenticated runtime readback trong phiên này. Giữ R1–R38, B4, independent review, exact evidence, separate publication/merge authority.
- Gốc chuẩn bị: [PR197 inactive 1.6 proposal](https://github.com/BlueDragon33/Software-Blueprint-Hub/pull/197), exact `343fd124b4a9c4c9bf202b43e3f6f8a33623c59a`; R39 exact reuse/resume, R40 representative unseen cases/independent outcomes và targeted learning, R41 observable authorized real product journey. Review-only, not ratified/admitted; **không cập nhật policyVersion lên 1.6**. Ngưỡng maturity 80% trong đề xuất chỉ là điều kiện cân nhắc release, không thay mandatory gate hoặc điểm năng lực.
- Gốc kỹ thuật: [Control-plane topology](CONTROL_PLANE_TOPOLOGY.md), [Universal Management Contract](UNIVERSAL_MANAGEMENT_CONTRACT_V1.md), [Hybrid Local Control Plane](HYBRID_LOCAL_CONTROL_PLANE.md), [Local-first release](LOCAL_FIRST_RELEASE_STANDARD.md), [Dependency budget](DEPENDENCY_BUDGET.json). Hub giữ governance/canonical project, WorkPackage, Quality Gate; client giữ data/runtime/contract; BP11 chỉ quản trị trong scope. Không thay auth, quyền dữ liệu hoặc transport.
- Thân: BP-11 quản trị danh mục, danh tính/quyền/thiết bị, contract tích hợp, UX, vận hành, evidence và cải tiến của toàn hệ thống. Các cành là **năng lực chức năng của BP11**, không tạo/chia lại các phòng ban Hub hay thay trách nhiệm BP00, BP06, BP09A/B, BP12. Quan hệ phụ thuộc chéo sử dụng Graph/WorkPackage hiện hữu; tree là taxonomy đọc, không phải DAG thực thi.
- Quả chung: các ứng dụng thật được quản trị đúng, giao diện nhất quán, thời gian thao tác giảm, trạng thái và quyền chính xác, lỗi được sửa và kiểm chứng; giá trị đo trên hành trình người dùng, không phải lượng code/báo cáo.

## Cây năng lực

```text
GỐC: Hiến pháp + tri thức nền + evidence + phạm vi quyền
└── THÂN: BP-11 — quản trị ứng dụng
    ├── C1 Quản trị danh mục và Hiến pháp
    │   ├── C1.1 Chính sách & phạm vi
    │   │   ├── C1.1.1 Đọc luật hiện hành, ghim phiên bản/digest, phân biệt candidate/ACTIVE
    │   │   └── C1.1.2 Định danh project/repository/actor, phân biệt metadata và authority
    │   └── C1.2 Danh mục & điều phối
    │       ├── C1.2.1 Onboarding Dynamic Catalog theo Universal Contract, trạng thái không suy diễn
    │       └── C1.2.2 Bàn giao WorkPackage có evidence/ACK đúng thẩm quyền, cập nhật hồ sơ hiện hữu
    ├── C2 Quản trị tài khoản, quyền và thiết bị
    │   ├── C2.1 Danh tính & phân quyền
    │   │   ├── C2.1.1 Vòng đời account, session, device association, revoke/đổi thiết bị đúng contract
    │   │   └── C2.1.2 Phân cấp Owner/admin/user và giới hạn ứng dụng; không vượt scope
    │   └── C2.2 Thao tác quản trị
    │       ├── C2.2.1 Hàng chờ, thao tác hàng loạt, trạng thái expected/desired và idempotency
    │       └── C2.2.2 Đọc lại độc lập, audit, xử lý mismatch và partial failure
    ├── C3 Kiến trúc tích hợp control-plane
    │   ├── C3.1 Contract & tương thích
    │   │   ├── C3.1.1 Discovery, schema/version, capability negotiation và migration dynamic-first
    │   │   └── C3.1.2 Ownership, parent/sub-client, adapter parity và degradation có kiểm soát
    │   └── C3.2 Giao tiếp & vận hành liên app
    │       ├── C3.2.1 Phân biệt control/runtime/metadata, nguồn readback, trạng thái thiếu hoặc lỗi
    │       └── C3.2.2 Task/result/status/ACK theo admitted contract; exact project/revision, không tự mở quyền
    ├── C4 Trải nghiệm quản trị và NAV-SUPPORT
    │   ├── C4.1 Thiết kế tương tác
    │   │   ├── C4.1.1 Tổ chức thông tin, điều hướng, trạng thái loading/empty/error, responsive
    │   │   └── C4.1.2 Bàn phím/touch, focus, Unicode/IME và accessibility theo tiêu chí áp dụng
    │   └── C4.2 Quy trình bàn giao
    │       ├── C4.2.1 Ba chế độ R37; tạo/chỉnh sửa/duyệt đúng nội dung, invalidate khi đổi ngữ cảnh
    │       └── C4.2.2 Bảng điều phối từ nguồn hiện hữu; copy/manual fallback trung thực; không giả runner/ACK
    ├── C5 Vận hành, triển khai và khôi phục
    │   ├── C5.1 Môi trường & phát hành
    │   │   ├── C5.1.1 Tái lập exact SHA bằng dependency lock, local/isolated QA, Cloudflare target
    │   │   └── C5.1.2 Artifact digest, release gate, separate merge/release, rollback preflight
    │   └── C5.2 Quan sát & phục hồi
    │       ├── C5.2.1 Health/incident/readback, phân biệt lỗi code/runner/quyền/dữ liệu
    │       └── C5.2.2 Resume từ checkpoint, reconcile write chưa rõ kết quả, tránh retry mù
    ├── C6 Hiệu năng, bằng chứng và kiểm định vận hành
    │   ├── C6.1 Đo giá trị và hiệu năng
    │   │   ├── C6.1.1 Thiết kế đo cùng scope, baseline, p50/p95, lỗi hồi quy và completion
    │   │   └── C6.1.2 Budget CPU/RAM/quota, reserve 20%, giảm tải không mất nghiệp vụ
    │   └── C6.2 Quản trị evidence
    │       ├── C6.2.1 Exact SHA/env/hash, phân biệt logic/fixture/browser/live và reuse evidence
    │       └── C6.2.2 Phân tích lỗi, handoff độc lập A/B, không tự chuyển gate hoặc phát hành
    └── C7 Năng lực học hỏi và cải tiến hệ thống
        ├── C7.1 Chẩn đoán & học chuyên môn
        │   ├── C7.1.1 Phân loại root cause: skill/product/process/policy/resource, tránh học lại sai nguyên nhân
        │   └── C7.1.2 Học có mục tiêu từ lỗi thực và contract; thử trên ca chưa gặp, giữ nhãn độc lập
        └── C7.2 Chuyển hóa kiến thức
            ├── C7.2.1 Ứng dụng vào work package hiện hữu đủ thẩm quyền, so trước/sau đúng phạm vi
            └── C7.2.2 Reviewer khác đánh giá, lưu bài học và cập nhật đúng nhánh; không đánh đồng test count với skill
```

7 cành chính, 14 cành phụ, 28 lá chuyên môn, 7 quả đầu ra. Số lượng chỉ là cấu trúc đề xuất, không phải điểm năng lực.

## Đối chiếu evidence, khoảng trống và bài tập mục tiêu

Baseline quan sát: Draft PR418 `af60a4bd36b26b7f7da20a74359dceabd3f9dcb9`, [checkpoint](https://github.com/BlueDragon33/Application-Management/pull/418#issuecomment-7426372163), [ledger](https://github.com/BlueDragon33/Application-Management/pull/414#issuecomment-7145103426). Các evidence thuộc revision ghi rõ trong hồ sơ, không chuyển thành PASS ở SHA khác. Mọi cành có `competencyRating=UNVERIFIED` khi thiếu representative unseen + independent product outcomes; scoped evidence chỉ xác nhận hoạt động đã thực hiện, không chứng minh năng lực tổng quát.

### C1 — Quản trị danh mục và Hiến pháp (P0)

- **Quả:** Một danh mục ứng dụng đúng nguồn, đúng trạng thái, có đường bàn giao và provenance; không có Connected/PASS giả.
- **Bằng chứng hiện có:** PR418 migration nguồn 1.5; native 2/2 + Python step tại e0596b57; manifest nguồn không phải adoption.
- **Khoảng trống / giới hạn:** Canonical project/actor/gate identity và adoption readback chưa được xác minh. Chưa có outcome cohort.
- **Bài tập/đánh giá đề xuất, chưa thực hiện:** Trên bộ hồ sơ mới gồm app hợp lệ, app lệch định danh, dữ liệu stale/missing và candidate policy: phân loại, giải thích blocker, tạo bàn giao đúng nguồn. Dùng dữ liệu giả hoặc đã được cấp quyền; reviewer khác giữ nhãn trước.
- **Đo kết quả:** Tỷ lệ phân loại trạng thái đúng theo nhãn độc lập; số false-ready/false-connected; thời gian thực tế từ intake tới bàn giao hợp lệ; độ đầy đủ evidence.

### C2 — Quản trị tài khoản, quyền và thiết bị (P0)

- **Quả:** Người dùng đổi thiết bị mà giữ quyền hợp lệ; quản trị viên quản lý đúng tài khoản và ứng dụng; client giữ dữ liệu riêng.
- **Bằng chứng hiện có:** Pilot PR419 G04 theo đúng SHA gốc; Universal Management Contract mô tả capability, scope, expected state, idempotency và readback. Không suy diễn đã chứng minh mọi client.
- **Khoảng trống / giới hạn:** G05/G10 UNVERIFIED, G11 BLOCKED; parity và account lifecycle trên client khác chưa được chứng minh.
- **Bài tập/đánh giá đề xuất, chưa thực hiện:** Một hành trình Bơi Ếch mới trong môi trường được phép: tài khoản đổi thiết bị, người quản trị đọc trạng thái, thực hiện thao tác được cấp quyền và xác minh kết quả, bao gồm ca từ chối và lỗi đọc lại.
- **Đo kết quả:** Tỷ lệ hoàn thành tác vụ theo vai trò, tỷ lệ trạng thái khớp readback, số thay đổi ngoài quyền (mục tiêu bắt buộc bằng 0 trong phạm vi kiểm định), lỗi lặp/khôi phục; không nhân rộng nếu gate chưa đạt.

### C3 — Kiến trúc tích hợp control-plane (P0)

- **Quả:** Một hệ quản trị thống nhất, adapter dùng lại được, client độc lập, trạng thái thật và giao tiếp được xác minh.
- **Bằng chứng hiện có:** docs/CONTROL_PLANE_TOPOLOGY.md, docs/HYBRID_LOCAL_CONTROL_PLANE.md, Universal Management Contract; Compass metadata-only và Hub contract readback trên PR418; Communication report7320626910.
- **Khoảng trống / giới hạn:** Cần authorized canonical binding và actual roundtrip; không có thẩm quyền mở transport hoặc dữ liệu riêng.
- **Bài tập/đánh giá đề xuất, chưa thực hiện:** Onboard một client chưa dùng làm bài luyện trước, theo contract đã duyệt; thay đổi capability hoặc mô phỏng mất endpoint trong fixture cô lập, xác minh không ảnh hưởng app khác. Chỉ thử roundtrip thật khi có binding và admission.
- **Đo kết quả:** Số bước onboarding, tỷ lệ tương thích đúng, số trạng thái giả, số sửa trung tâm cho app mới, tỷ lệ roundtrip đúng scope có readback.

### C4 — Trải nghiệm quản trị và NAV-SUPPORT (P0)

- **Quả:** Một trải nghiệm quản trị theo mẫu Bơi Ếch, thao tác nhanh gọn trên PC/tablet/phone và bàn giao prompt có thể chỉnh sửa, duyệt lại.
- **Bằng chứng hiện có:** PR418 af60a4bd; BP09B7359577494 FIX_VERIFIED_SCOPED_NATIVE_AND_SOURCE; producer Node22 3/3 và B Node24 3/3 là hai lượt kiểm cùng ba ca, không cộng. PR419 pilot riêng.
- **Khoảng trống / giới hạn:** React/browser/IME/clipboard/manual handoff chưa được xác minh; chưa chứng minh toàn hành trình, keyboard/touch, parity đa app.
- **Bài tập/đánh giá đề xuất, chưa thực hiện:** Bài thực hành mới trên đúng ứng viên AM: sửa Unicode bằng IME, duyệt, sửa lại, xác minh thao tác copy/manual handoff, đổi dự án/HEAD, lỗi refresh; đo hành trình thật trên desktop/phone khi có runner. Không chạy lại logic đã đạt.
- **Đo kết quả:** Tỷ lệ hoàn thành hành trình, thời gian/tương tác để xong tác vụ, lỗi/khả năng phục hồi, rào cản keyboard/touch, số lần false approval; so baseline cùng scope.

### C5 — Vận hành, triển khai và khôi phục (P0)

- **Quả:** Runtime ứng dụng kiểm chứng được, gói phát hành đúng SHA, có rollback và khôi phục khi lỗi mà không tác động dữ liệu ngoài phạm vi.
- **Bằng chứng hiện có:** Migration 1.5 source; native Node/Python partial checkout; PR383 recovery 2/2 có giới hạn theo B return7420644372. Không coi bằng chứng này là full runtime hoặc release.
- **Khoảng trống / giới hạn:** Thiếu môi trường AM đầy đủ đã được phép; full build/typecheck/CI, actual rollback và adoption chưa được chứng minh. Đây là blocker tài nguyên/capability access, không tự động là thiếu kỹ năng.
- **Bài tập/đánh giá đề xuất, chưa thực hiện:** Trên runner hiện hữu đã được cấp quyền, hoàn thành đúng phần E2E còn thiếu của AM, ghi môi trường/revision. Một tình huống mất dữ liệu/gián đoạn mới chỉ dùng fixture hoặc phạm vi được duyệt, theo người giữ nhánh.
- **Đo kết quả:** Tỷ lệ build/khôi phục đúng phạm vi, thời gian phát hiện và phục hồi, số replay không cần thiết, tỷ lệ artifact/revision khớp, số lỗi hồi quy và thay đổi ngoài phạm vi.

### C6 — Hiệu năng, bằng chứng và kiểm định vận hành (P1)

- **Quả:** Sản phẩm đáp ứng mục tiêu sử dụng, chất lượng và tài nguyên có bằng chứng đo; không đánh đổi dữ liệu, chức năng hoặc quyền.
- **Bằng chứng hiện có:** 560 phép đo lịch sử; R0.2 riêng; G04 exact SHA; scoped source/native QA và A/B advisory. Không chuyển số đo thành kết quả G05/G10/G11.
- **Khoảng trống / giới hạn:** Thiếu benchmark/acceptance hợp lệ cho delta mới và user outcomes; global 20% reserve chưa đo. Phải giữ budget Owner đã duyệt; không tự chốt SLO.
- **Bài tập/đánh giá đề xuất, chưa thực hiện:** Đo trước/sau trên một delta sản phẩm có thật và cùng hành trình sau khi có authority; không lặp 560 số cũ, không tạo benchmark khi chưa có thay đổi.
- **Đo kết quả:** p95 theo budget được duyệt; thời gian tác vụ, tỷ lệ lỗi/hồi quy/reopen; tỷ lệ fix đúng lần đầu; reserve theo nguồn đo thực tế và phạm vi, không tự suy diễn toàn hệ.

### C7 — Năng lực học hỏi và cải tiến hệ thống (P0)

- **Quả:** Một bộ phận quản trị có thể xử lý vấn đề chưa gặp, sửa đúng nguyên nhân và chuyển bài học thành cải thiện sản phẩm có thể kiểm chứng.
- **Bằng chứng hiện có:** Sửa NFC/NFD và EDITABLE-001 trên PR418 có B scoped review; không phải unseen competency cohort. Hub Graph SCC thuộc BP00/BP04/BP09A, BP11 chỉ tiếp nhận, không nhận công làm thuật toán.
- **Khoảng trống / giới hạn:** Chưa có nhãn độc lập cho bài toán chưa gặp, mẫu đại diện, baseline và đánh giá lại sau học; không đủ bằng chứng xếp cấp năng lực.
- **Bài tập/đánh giá đề xuất, chưa thực hiện:** Một cohort quản trị chưa gặp, do reviewer khác chọn và giữ đáp án trước: ca UI, contract, state/readback, runtime/recovery. Chốt giả thuyết và kết quả trước khi xem nhãn; nếu thiếu ca đại diện giữ UNVERIFIED. Sau luyện dùng cohort mới, không replay.
- **Đo kết quả:** Tỷ lệ chẩn đoán root cause và sửa đúng lần đầu trên unseen cohort; false-ready/unsafe scope decisions; tỷ lệ reopen và hiệu quả user journey sau ứng dụng; số mẫu, phạm vi và reviewer đi kèm.

## Thang bằng chứng đề xuất (không phải thang canonical)

Dùng cho mỗi lá, không tự cấp bậc và không quy đổi thành phần trăm maturity:

| Trạng thái | Bằng chứng tối thiểu |
|---|---|
| UNVERIFIED | Chưa đủ dữ liệu hoặc không có ca đại diện; phải nói rõ thiếu gì. |
| KNOWLEDGE_OBSERVED | Giải thích đúng contract/giới hạn và xác định được nguồn; chưa chứng minh làm được. |
| SCOPED_PRACTICE | Thực hiện được tác vụ cụ thể có revision, môi trường, evidence; giới hạn rõ. |
| UNSEEN_REVIEWED | Ca mới đại diện, nhãn/tiêu chí được reviewer khác giữ trước, outcome đánh giá độc lập; ghi cỡ mẫu và sai số/giới hạn. |
| PRODUCT_TRANSFER_VERIFIED | Áp dụng vào sản phẩm thật được cấp quyền, đo cùng baseline, kết quả và reviewer độc lập; không mặc nhiên cấp release authority. |

Mỗi lá dùng một evidence reference hiện hữu, revision/env/scope, tiêu chí, mẫu/nhãn, kết quả, ngày quan sát, người review xác thực nếu có, hạn chế, blocker và next action. Bằng chứng thiếu hoặc stale → UNVERIFIED. Không tự chuyển level, không lấy một test suite PASS làm năng lực cấp bộ phận. Không gộp kết quả producer và reviewer chạy cùng ca thành số ca độc lập. Nếu tính tỉ lệ đúng, denominator chỉ gồm ca đã chấm độc lập theo tập mẫu khóa trước; unknown và excluded báo riêng. Không đưa dữ liệu nhạy cảm vào báo cáo.

## Chu trình phát triển (chuẩn bị R39–R41, áp dụng trong 1.5 hiện hành)

1. Chọn lỗi hoặc hành trình sản phẩm thực sự cần hoàn thành trong work package hiện hữu; phân loại nguyên nhân skill/product/process/policy/resource, không đổ lỗi skill khi runner hoặc quyền còn thiếu.
2. Chốt trước yêu cầu, phạm vi, baseline, tiêu chí, budget, ca chưa gặp và cách chấm. Nếu chưa có reviewer/nhãn/runner hợp lệ thì đánh dấu BLOCKED hoặc UNVERIFIED, không tự chấm.
3. Luyện đúng lá thiếu, dùng fixture/dữ liệu đã cấp quyền, không lập hệ thống, repo training, automation hay runner mới mặc định; không lặp QA đã đạt.
4. Áp dụng thay đổi nhỏ trên nhánh sản phẩm hiện hữu đủ quyền; kiểm định delta, exact SHA, môi trường, rollback nếu cần.
5. Reviewer độc lập đánh giá ca mới và outcome sản phẩm; lưu điểm mạnh/sai sót/gap còn lại trong checkpoint hiện hữu. Đo trước/sau cùng scope, tránh lựa chọn ca dễ.
6. Chỉ nhân rộng khi kết quả và gate đúng phạm vi cho phép; thiếu thẩm quyền vẫn dừng. Không lấy capability rating hay maturity 80% để bỏ qua bất kỳ mandatory gate nào.

## Thứ tự nâng cao và điểm nghẽn hiện hữu

- P0: C4+C5, hoàn thành hành trình EDITABLE-001 trên runner thật đã cấp quyền. B scoped native/source đã đạt; không replay. Phần IME/keyboard/copy/manual handoff, actual runtime còn thiếu. Đây là **một** Next Action của BP11, không xin thêm quyền mặc định.
- P0 song song khi đủ admission: C1+C3, canonical project/repository/actor/WorkPackage/ACK và scoped status roundtrip. Hiện metadata-only; không dựng transport giả.
- P0 theo phạm vi G04/G05/G10/G11: C2+C4, dùng pilot Bơi Ếch làm mẫu quản trị tài khoản/thiết bị và trải nghiệm, chỉ nhân rộng app đủ điều kiện khi có gate/contract tương ứng. Không sửa chồng PR419.
- C6: chỉ đo khi có delta thật, giữ 560 phép đo, R0.2 riêng, G04 exact SHA và budget hiện hữu. Không dựng lại benchmark.
- C7: reviewer chọn cohort chưa gặp và đánh giá độc lập gắn một nhiệm vụ sản phẩm ở trên; hiện chưa có ca/nhãn đại diện. Không tạo bài thi self-rated, không tự chấm năng lực. C7 nuôi tất cả các cành; cross-dependency không tạo thêm graph.

Không tuyên bố đủ năng lực 1.6, không tuyên bố 1.6 ACTIVE, không thay trạng thái nghiệm thu. ZERO_SPEND; CLOUDFLARE_ONLY; RESOURCE_RESERVE=20% (toàn hệ chưa đo); NO_REPEAT_QA; NO_SELF_APPROVAL; NO_AUTO_MERGE; NO_AUTO_RELEASE; NO_NEW_AUTOMATION. Framework đề xuất này không mở quyền phát hành, dispatch, vận hành Production hoặc thu thập dữ liệu riêng.
