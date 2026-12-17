# LinguLearn — Project Context & Working Agreement (`Agen.md`)

## 1. Tổng quan dự án & Nhóm thực hiện
- **Tên dự án:** LinguLearn — Ứng dụng học ngoại ngữ cá nhân hóa (Web/Mobile, triển khai chính bằng React Native & Expo).
- **Ngữ cảnh đồ án:** Đồ án chuyên ngành 1 / DACN — ngành Công nghệ Phần mềm, VKU (Trường Đại học Công nghệ Thông tin và Truyền thông Việt - Hàn), hướng dẫn bởi **ThS. Trần Đình Sơn**.
- **Thành viên:** Trương Huỳnh Đạt (`23IT.B040`, `23SE4`) & Phạm Ngọc Long.
- **Tài liệu báo cáo tham chiếu:** `BaoCaoDACN2.docx` (cấu trúc Lời cảm ơn, Chương 1–4, Kết luận, Tài liệu tham khảo).

## 2. Kiến trúc & Công nghệ cốt lõi
- **Frontend:** React Native & Expo (chạy trên Expo Go trong quá trình phát triển/test nhanh; ưu tiên giải pháp tương thích Expo Go nếu không yêu cầu build native riêng).
- **Backend / Database:** Firebase Realtime Database.
- **AI Architecture (Hybrid AI):**
  - Phân loại/nhận diện lỗi ngữ pháp kết hợp mô hình fine-tuned (DistilBERT) và dịch vụ LLM qua `aiService` / `llmService`.
  - Lưu ý môi trường Expo Go: tính năng nói/nghe ưu tiên ghi âm ngắn gửi qua Gemini + `expo-speech` thay vì phụ thuộc thư viện STT native nếu chưa build dev client.

## 3. Cấu trúc dữ liệu Firebase Realtime Database
- `users/$uid`: thông tin hồ sơ, trình độ/mục tiêu (`cefrLevel`), `avatarId`, `frameId`...
- `userProgress/$uid`: tổng `xp`, `accountLevel` (cấp độ vĩnh viễn), `streak` (chuỗi ngày học), `weakTopics` (nhóm lỗi & tần suất/mức cải thiện), cờ thành tích vĩnh viễn (ví dụ `achievements.weeklyRank1`, không để mất khi reset XP tuần).
- `weeklyLeaderboard/$weekKey/$uid`: bảng xếp hạng theo tuần (`weeklyXp`, hiển thị Top 3, đồng bộ `avatarId`/`frameId`).
- `dailyChallenge/$uid/$dateKey`: thử thách 3 phút mỗi ngày (3 câu ngắn ưu tiên `weakTopics` + theo CEFR, thưởng `+30 XP`, cập nhật `streak`).
- `weeklyReports/$uid/$weekKey`: báo cáo tiến độ tuần do AI tạo, cache theo `$weekKey`.
- `chats/$uid`, `tutorSessions/$uid` (hoặc `tutor_sessions/$uid`), `exercises/$uid`.

## 4. Quy ước làm việc & Sửa code bắt buộc
1. **Tiết kiệm token & sửa tối thiểu:** Chỉ đọc/sửa đúng các file liên quan trực tiếp đến yêu cầu, không quét toàn bộ repo nếu không cần, không viết lại những phần không liên quan và không giải thích dài dòng.
2. **Giữ nguyên Design System & luồng hiện có:** Tôn trọng màu sắc, layout, component chung (`AvatarWithFrame`, v.v.) và logic nghiệp vụ đang chạy ổn định.
3. **Chịu lỗi & trải nghiệm khi demo:**
   - Có chấm cục bộ/fallback khi phù hợp (ví dụ câu trắc nghiệm có đáp án chuẩn hoặc ngân hàng câu hỏi dự phòng theo CEFR A1–C1 khi AI lỗi/quá tải).
   - Có retry backoff khi gặp lỗi mạng/timeout/quá tải AI (`429`, `503`, `high demand`).
   - Có cờ khóa thao tác (`isLoading` / `isSubmitting`) để tránh bấm đúp gây cộng trùng XP hoặc ghi đè dữ liệu.
   - Dùng `console.warn` thay vì `console.error` cho các lỗi tạm thời/mạng/AI để tránh bật LogBox đỏ khi test/demo.
4. **Ngôn ngữ giao tiếp:** Phản hồi bằng tiếng Việt rõ ràng, ngắn gọn, đi thẳng vào giải pháp và code/diff cần áp dụng.

## 5. Quy ước Commit & Push lên GitHub
- **Chia nhỏ commit theo từng nhóm thay đổi:** Khi được yêu cầu push thay đổi lên GitHub, **không** gộp tất cả thay đổi vào một commit lớn duy nhất mà phải tách thành nhiều commit nhỏ, rõ ràng theo từng chức năng/file/nhóm sửa đổi để dễ theo dõi và đọc lại lịch sử.
- **Đặt tên commit cực gọn (2–3 chữ):** Mỗi message commit cố gắng viết ngắn gọn trong khoảng **2–3 chữ** (ví dụ: `fix quiz timeout`, `hide quiz hint`, `sync avatar frame`, `add daily challenge`, `update db rules`), tránh câu dài dòng.
- **Kiểm tra trước khi push:** Chỉ stage/commit đúng những thay đổi liên quan, không kéo nhầm file rác/tạm, và push sau khi đã sắp xếp thứ tự các commit gọn gàng.