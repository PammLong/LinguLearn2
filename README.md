# 🌍 LinguLearn - AI-Powered Language Learning App

<p align="center">
  <img src="https://img.shields.io/badge/React%20Native-0.76-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React Native" />
  <img src="https://img.shields.io/badge/Expo-SDK%2052-000020?style=for-the-badge&logo=expo&logoColor=white" alt="Expo" />
  <img src="https://img.shields.io/badge/Google%20Gemini-API-8E75C2?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Gemini AI" />
  <img src="https://img.shields.io/badge/Firebase-Realtime%20%26%20Auth-FFCA28?style=for-the-badge&logo=firebase&logoColor=black" alt="Firebase" />
  <img src="https://img.shields.io/badge/NativeWind-v4%20(Tailwind)-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="NativeWind" />
  <img src="https://img.shields.io/badge/State-Zustand-764ABC?style=for-the-badge&logo=redux&logoColor=white" alt="Zustand" />
  <img src="https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge" alt="License MIT" />
</p>

<p align="center">
  <strong>LinguLearn</strong> là ứng dụng di động hỗ trợ học ngoại ngữ cá nhân hóa thế hệ mới. Bằng việc kết hợp sức mạnh của <strong>Mô hình ngôn ngữ lớn (Google Gemini)</strong> và nền tảng <strong>Firebase Real-time</strong>, LinguLearn mang đến môi trường luyện tập phản xạ giao tiếp tự nhiên 24/7, tự động sửa lỗi ngữ pháp và tạo bài kiểm tra đánh giá thích ứng theo từng cấp độ người học.
</p>

---

## 📱 Giao diện & Trải nghiệm người dùng (Demo)

| Màn hình chính (Home) | Gia sư AI (LinguTutor) | Trắc nghiệm thích ứng (Quiz) | Hồ sơ & Trình độ (Profile) |
| :---: | :---: | :---: | :---: |
| ![Home Screen](https://via.placeholder.com/260x520/f8fafc/1e293b?text=Chèn+ảnh+HomeScreen) | ![Tutor Screen](https://via.placeholder.com/260x520/f8fafc/1e293b?text=Chèn+ảnh+TutorScreen) | ![Quiz Screen](https://via.placeholder.com/260x520/f8fafc/1e293b?text=Chèn+ảnh+QuizScreen) | ![Profile Screen](https://via.placeholder.com/260x520/f8fafc/1e293b?text=Chèn+ảnh+ProfileScreen) |

> 💡 *Các ảnh demo thực tế trên thiết bị sẽ được cập nhật tại các vị trí placeholder trên.*

---

## ✨ Tính năng nổi bật (Key Features)

- 💬 **Chat AI hỏi đáp linh hoạt:** Hỏi đáp, tìm hiểu ngữ pháp/từ vựng hoặc trò chuyện tự do bằng tiếng Việt và tiếng Anh. Lịch sử được lưu trong `chats/{uid}/chat_messages`.
- 🗣️ **Gia sư AI luyện hội thoại:** Chọn chủ đề, trò chuyện hoàn toàn bằng tiếng Anh và kết thúc buổi học để nhận điểm tổng quan, điểm mạnh, lỗi cần sửa và mẫu câu đề xuất. Phiên được lưu trong `tutorSessions/{uid}`.
- 📝 **Kiểm tra thích ứng đa dạng:** Chọn số lượng câu và luyện trắc nghiệm, điền từ hoặc dịch Anh → Việt; câu trả lời được chấm ngay, câu dịch được AI đánh giá ngữ nghĩa. Đề và giải thích bám theo CEFR (A1–C1), có chế độ ôn điểm yếu cá nhân.
- 🎯 **Gợi ý hội thoại & hồ sơ năng lực:** Gia sư AI gợi ý câu trả lời tiếng Anh kèm nghĩa tiếng Việt; lỗi sai từ quiz và phiên Gia sư được tổng hợp theo nhóm để cá nhân hóa bài ôn tập.
- ⚡ **Đồng bộ thời gian thực với Firebase:** Lưu trữ toàn bộ lịch sử tin nhắn trò chuyện, tiến độ làm bài tập và điểm số lên Firebase Real-time Database.
- 🎨 **Giao diện hiện đại & Mobile-first:** Tận dụng hệ thống Utility Classes từ NativeWind (Tailwind CSS) giúp ứng dụng có giao diện mượt mà, đồng bộ và tối ưu thao tác trên thiết bị di động.
- 🐻 **Quản lý trạng thái nhẹ & hiệu quả với Zustand:** Giảm tải re-render không cần thiết, quản lý phiên đăng nhập và luồng dữ liệu mượt mà.

---

## 🛠️ Công nghệ và Thư viện sử dụng (Tech Stack)

| Phân hệ | Công nghệ / Thư viện | Vai trò |
| :--- | :--- | :--- |
| **Mobile Core** | React Native, Expo (SDK 52) | Nền tảng phát triển ứng dụng di động đa nền tảng (iOS & Android) |
| **Styling** | NativeWind v4, Tailwind CSS | Xây dựng giao diện UI tiện lợi qua utility classes |
| **Navigation** | React Navigation (Native Stack, Bottom Tabs) | Quản lý luồng chuyển trang và thanh điều hướng chính |
| **State Management**| Zustand | Quản lý trạng thái xác thực và hồ sơ học viên |
| **Artificial Intelligence** | Google Gemini API | Chat AI song ngữ, hội thoại theo chủ đề, phân tích buổi học và sinh đề |
| **Backend & Cloud** | Firebase Authentication, Real-time Database | Xác thực người dùng, lưu trữ dữ liệu hội thoại và kết quả học tập |
| **Local Storage** | AsyncStorage | Lưu trữ phiên đăng nhập và thiết lập ngoại tuyến trên máy khách |

Các tác vụ Gemini được tập trung trong `src/services/llmService.js` (`generalChat`,
`tutorReply`, `evaluateTutorSession`, `generateExercises` và `gradeTranslations`).
Cấp độ tài khoản nằm ở `users/{uid}/currentLevel`; thống kê điểm yếu được lưu dưới
`userProgress/{uid}/mistakeProfile`, theo cùng Rules owner-only hiện có.

## 🎨 Design System & UI Kit

Design tokens dùng chung nằm trong `src/theme/tokens.js` (màu sắc, typography,
spacing, radius và shadow). Component UI được export từ `src/components/ui`:
`ScreenContainer`, `AppHeader`, `AppCard`, `AppButton`, `StatusBadge`,
`SectionHeader`, `StatTile`, `EmptyStateView` và `IconBadge`. Icon giao diện sử
dụng Ionicons từ `@expo/vector-icons`.

Ví dụ dùng trong màn hình mới:

```jsx
import { AppButton, AppCard, IconBadge } from "../components/ui";
import { colors, spacing } from "../theme/tokens";

<AppCard style={{ marginBottom: spacing.lg }}>
  <IconBadge icon="book-outline" tone="primary" />
  <AppButton
    title="Bắt đầu học"
    icon="arrow-forward"
    onPress={onStart}
    style={{ backgroundColor: colors.primary }}
  />
</AppCard>
```

NativeWind giữ các utility class hiện có nhưng ánh xạ xanh dương sang Indigo và
xanh lá sang Teal theo cùng bảng màu.

---

## 🚀 Hướng dẫn cài đặt và Khởi chạy (Getting Started)

### 1. Yêu cầu môi trường (Prerequisites)
- [Node.js](https://nodejs.org/) phiên bản LTS (khuyến nghị **Node 18** trở lên).
- Trình quản lý gói `npm` hoặc `yarn`.
- Điện thoại thật đã cài đặt ứng dụng **Expo Go** (tải trên [Google Play Store](https://play.google.com/store/apps/details?id=host.exp.exponent) hoặc [Apple App Store](https://apps.apple.com/app/expo-go/id982107779)) hoặc máy ảo Android Emulator / iOS Simulator.

---

### 2. Tải mã nguồn về máy (Clone Repository)
```bash
git clone https://github.com/PammLong/LinguLearn2
cd LinguLearn2
```

---

### 3. Cài đặt các gói phụ thuộc (Dependencies)
Chạy lệnh cài đặt toàn bộ thư viện cần thiết:
```bash
npm install
```

---

### 4. Thiết lập biến môi trường (Environment Variables)
Tạo tệp `.env` tại thư mục gốc của dự án (hoặc sao chép từ file mẫu [.env.example](file:///c:/University/nam4/DACN2/LinguLearn2/.env.example)):

```bash
# Windows PowerShell
Copy-Item .env.example .env

# Linux / macOS
cp .env.example .env
```

Mở file `.env` và điền các khóa cấu hình thực tế của bạn:

```env
# -------------------------------------------------------------
# Cấu hình Firebase (Lấy từ Firebase Console > Project Settings)
# -------------------------------------------------------------
EXPO_PUBLIC_FIREBASE_API_KEY=AIzaSy...
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=your-app-id.firebaseapp.com
EXPO_PUBLIC_FIREBASE_DATABASE_URL=https://your-project-default-rtdb.<region>.firebasedatabase.app
EXPO_PUBLIC_FIREBASE_PROJECT_ID=your-app-id
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=your-app-id.appspot.com
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=1234567890
EXPO_PUBLIC_FIREBASE_APP_ID=1:1234567890:web:abcdef123456

# -------------------------------------------------------------
# Cấu hình Google Gemini AI (Lấy từ Google AI Studio)
# -------------------------------------------------------------
EXPO_PUBLIC_GEMINI_API_KEY=AIzaSy_YOUR_GEMINI_API_KEY
```

> ⚠️ **Lưu ý bảo mật:** File `.env` chứa cấu hình riêng và đã được khai báo trong `.gitignore`. Không đẩy file `.env` thật lên kho lưu trữ công khai!
> Ứng dụng hiện dùng model `gemini-3.5-flash-lite`, phù hợp với project/key mới. Sau khi đổi khóa, khởi động lại Metro bằng `npx expo start -c`; nếu chạy APK đã build, cần build APK mới.
> `EXPO_PUBLIC_*` được nhúng vào ứng dụng di động và có thể bị trích xuất. Chỉ dùng để thử nghiệm; bản production nên gọi Gemini qua backend giữ khóa trong secret store.

Realtime Database Rules được cấu hình trong `database.rules.json`. Sau khi cài Firebase CLI và đăng nhập, triển khai Rules lên đúng project:

```bash
firebase login
firebase deploy --only database --project your-firebase-project-id
```

Hoặc sao chép nội dung `database.rules.json` vào Firebase Console → Realtime Database → Rules rồi nhấn **Publish**. Dùng chính xác Database URL được hiển thị trong Firebase Console.
Rules cũng cấp quyền đọc bảng `weeklyLeaderboard` cho người dùng đã đăng nhập và chỉ cho phép ghi vào mục có UID của chính họ. Cần deploy Rules sau khi cập nhật file để bảng xếp hạng hoạt động.
XP tuần được reset theo ISO week khi ứng dụng đọc tiến độ hoặc ghi nhận XP; người dùng không hoạt động sẽ được reset ở lần mở ứng dụng tiếp theo. Muốn reset đúng thời điểm cho mọi tài khoản, kể cả khi không có ai mở ứng dụng, cần thêm scheduled Cloud Function.

---

### 5. Khởi chạy ứng dụng
Chạy lệnh sau để khởi động máy chủ phát triển Metro Bundler:

```bash
npx expo start -c
```

**Cách xem ứng dụng:**
- **Trên thiết bị thật:** Mở ứng dụng **Expo Go**, dùng camera quét mã QR hiển thị trên màn hình terminal.
- **Trên Android Emulator:** Nhấn phím `a` trên bàn phím terminal.
- **Trên iOS Simulator:** Nhấn phím `i` trên bàn phím terminal (yêu cầu máy macOS có Xcode).

---

## 📂 Cấu trúc thư mục dự án (Project Structure)

```text
LinguLearn2/
├── assets/                     # Tài nguyên hình ảnh, biểu tượng ứng dụng
├── src/
│   ├── components/             # Các khối giao diện tái sử dụng
│   │   ├── ui/                 # Design System: AppCard, AppButton, IconBadge...
│   │   ├── common/             # Button, Card, Modal, Input...
│   │   │   ├── Button.js       # Nút bấm tích hợp NativeWind
│   │   │   └── Card.js         # Container bo góc, đổ bóng
│   │   └── home/
│   │       └── CourseCard.js   # Thẻ hiển thị chủ đề học & tiến độ
│   ├── constants/              # Dữ liệu tĩnh, bảng cấp độ CEFR, chủ đề
│   │   └── index.js
│   ├── navigation/             # Hệ thống điều hướng
│   │   ├── AppNavigator.js     # Phân luồng xác thực và ứng dụng chính
│   │   └── BottomTabNavigator.js # Home, Chat AI, Gia sư AI, Quiz, Profile
│   ├── screens/                # Màn hình chức năng
│   │   ├── ChatScreen.js       # Chat AI hỏi đáp Việt / Anh
│   │   ├── TutorScreen.js      # Luyện hội thoại và phân tích cuối buổi
│   │   ├── HomeScreen.js       # Trang chủ, lịch sử và lối tắt
│   │   ├── QuizScreen.js       # Làm bài tập trắc nghiệm thích ứng
│   │   └── ProfileScreen.js    # Hồ sơ và lựa chọn cấp độ
│   ├── services/               # Tích hợp API và dịch vụ bên thứ ba
│   │   ├── firebaseConfig.js   # Khởi tạo Auth & Realtime Database
│   │   ├── chatService.js      # Lịch sử Chat AI
│   │   ├── tutorService.js     # Vòng đời phiên Gia sư AI
│   │   └── llmService.js       # Prompt riêng cho Chat AI, Tutor và Quiz
│   ├── store/                  # Quản lý Global State với Zustand
│   │   └── useAuthStore.js     # Trạng thái đăng nhập & thông tin người dùng
│   ├── theme/
│   │   └── tokens.js           # Màu, typography, spacing, radius, shadow
│   └── utils/                  # Các hàm tiện ích dùng chung
├── .env.example                # File mẫu định nghĩa biến môi trường
├── App.js                      # Điểm khởi chạy của ứng dụng (Root Component)
├── app.json                    # Cấu hình ứng dụng Expo
├── babel.config.js             # Cấu hình Babel & NativeWind preset
├── global.css                  # Directives Tailwind CSS
├── metro.config.js             # Cấu hình Metro bundler với NativeWind v4
├── package.json                # Quản lý phiên bản thư viện
└── tailwind.config.js          # Khai báo theme, màu sắc và đường dẫn quét class
```

---

## 👥 Nhóm phát triển (Development Team)

Dự án được lên ý tưởng, thiết kế kiến trúc và phát triển bởi:

- **Trương Huỳnh Đạt** - *Frontend & AI Integration*
- **Phạm Ngọc Long** - *Fullstack Mobile & Database Architecture*

---

## 📄 Giấy phép (License)

Dự án được phát hành theo giấy phép **[MIT License](LICENSE)**. Bạn hoàn toàn có thể tự do sử dụng, chỉnh sửa và phân phối lại cho mục đích nghiên cứu và giáo dục.

