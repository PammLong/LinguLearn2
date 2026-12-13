import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Alert,
  Platform,
  StatusBar,
} from "react-native";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { signOut } from "firebase/auth";
import { auth } from "../services/firebaseConfig";
import { useAuthStore } from "../store/useAuthStore";
import {
  getCurrentISOWeekKey,
  subscribeToWeeklyLeaderboard,
  subscribeToUserProgress,
  subscribeToRecentExercises,
} from "../services/progressService";
import {
  MISTAKE_TYPE_LABELS,
  subscribeToLearnerMistakeProfile,
} from "../services/learnerProfileService";
import { getFirebaseSyncErrorMessage } from "../services/firebaseError";
import { Ionicons } from "@expo/vector-icons";
import {
  AppCard,
  AppButton,
  EmptyStateView,
  IconBadge,
  SectionHeader,
  StatusBadge,
} from "../components/ui";
import { colors, spacing } from "../theme/tokens";

export const HomeScreen = () => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const storeUser = useAuthStore((state) => state.user);
  const targetLanguage = useAuthStore((state) => state.targetLanguage);
  const currentLevel = useAuthStore((state) => state.currentLevel);
  const logoutStore = useAuthStore((state) => state.logout);
  const currentUser = auth.currentUser || storeUser;
  const uid = currentUser?.uid || "guest_user";

  // Lấy tên hiển thị hoặc trích xuất từ email
  const displayName =
    storeUser?.displayName ||
    currentUser?.displayName ||
    currentUser?.email?.split("@")[0] ||
    "Học viên LinguLearn";

  // State tiến độ học tập và bài tập gần nhất
  const [progress, setProgress] = useState({
    totalXp: 0,
    weeklyXp: 0,
    accountLevel: 1,
    streakDays: 0,
    lastActive: null,
  });
  const [leaderboardWeekKey, setLeaderboardWeekKey] = useState(
    () => getCurrentISOWeekKey()
  );
  const [weeklyLeaderboard, setWeeklyLeaderboard] = useState([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState("");
  const [leaderboardRetry, setLeaderboardRetry] = useState(0);
  const [recentExercises, setRecentExercises] = useState([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState("");
  const [historyRetry, setHistoryRetry] = useState(0);
  const [mistakeProfile, setMistakeProfile] = useState({
    counts: {},
    examples: {},
  });

  useEffect(() => {
    const intervalId = setInterval(() => {
      const currentWeek = getCurrentISOWeekKey();
      setLeaderboardWeekKey((previousWeek) =>
        previousWeek === currentWeek ? previousWeek : currentWeek
      );
    }, 60000);
    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (uid === "guest_user") {
      setWeeklyLeaderboard([]);
      setLeaderboardLoading(false);
      setLeaderboardError("");
      return undefined;
    }

    setLeaderboardLoading(true);
    setLeaderboardError("");
    return subscribeToWeeklyLeaderboard(
      leaderboardWeekKey,
      (entries) => {
        setWeeklyLeaderboard(entries);
        setLeaderboardLoading(false);
      },
      (error) => {
        setLeaderboardError(getFirebaseSyncErrorMessage(error));
        setLeaderboardLoading(false);
      }
    );
  }, [uid, leaderboardWeekKey, leaderboardRetry]);

  // 1. Lắng nghe dữ liệu thời gian thực mỗi khi trang chủ được hiển thị
  useFocusEffect(
    useCallback(() => {
      setRecentLoading(true);
      setRecentError("");
      // Lắng nghe điểm số và streak
      const unsubscribeProgress = subscribeToUserProgress(uid, (data) => {
        setProgress(data);
      });

      // Lắng nghe 5 bài trắc nghiệm gần nhất
      const unsubscribeExercises = subscribeToRecentExercises(
        uid,
        (exercises) => {
          setRecentExercises(exercises);
          setRecentLoading(false);
        },
        (error) => {
          setRecentError(getFirebaseSyncErrorMessage(error));
          setRecentLoading(false);
        }
      );
      const unsubscribeMistakes = subscribeToLearnerMistakeProfile(
        uid,
        setMistakeProfile,
        (error) => console.error("Không thể tải thống kê lỗi:", error)
      );

      return () => {
        if (typeof unsubscribeProgress === "function") unsubscribeProgress();
        if (typeof unsubscribeExercises === "function") unsubscribeExercises();
        if (typeof unsubscribeMistakes === "function") unsubscribeMistakes();
      };
    }, [uid, historyRetry, leaderboardWeekKey])
  );

  // Xử lý đăng xuất tài khoản
  const handleLogout = () => {
    Alert.alert("Đăng xuất", "Bạn có chắc chắn muốn đăng xuất khỏi tài khoản?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Đăng xuất",
        style: "destructive",
        onPress: async () => {
          try {
            await signOut(auth);
          } catch (error) {
            console.error("Lỗi đăng xuất Firebase:", error);
          }
          if (logoutStore) {
            logoutStore();
          }
        },
      },
    ]);
  };

  // Helper định dạng ngày giờ ngắn gọn
  const formatExerciseTime = (timestamp) => {
    if (!timestamp) return "";
    const date = new Date(timestamp);
    const today = new Date();
    const isToday = date.toDateString() === today.toDateString();

    const timeStr = date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    if (isToday) {
      return `Hôm nay, ${timeStr}`;
    }
    return `${date.getDate()}/${date.getMonth() + 1}, ${timeStr}`;
  };

  // Tính khoảng cách an toàn cho Header tránh notch, camera và status bar
  const topSafePadding =
    Math.max(
      insets.top,
      Platform.OS === "android" ? (StatusBar.currentHeight || 28) : 20
    ) + 14;

  return (
    <View className="flex-1 bg-slate-50">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingTop: topSafePadding,
          paddingHorizontal: 18,
          paddingBottom: Math.max(insets.bottom, 24) + 30,
        }}
        showsVerticalScrollIndicator={false}
      >
        <AppCard style={{ marginBottom: spacing.lg }}>
          <View className="flex-row items-center">
            <IconBadge icon="school-outline" tone="primary" size={50} iconSize={25} />
            <View className="ml-3 flex-1">
              <Text className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Chào mừng trở lại
              </Text>
              <Text numberOfLines={1} className="mt-0.5 text-xl font-extrabold text-slate-900">
                {displayName}
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Đăng xuất"
              onPress={handleLogout}
              className="h-10 w-10 items-center justify-center rounded-xl bg-slate-100"
            >
              <Ionicons name="log-out-outline" size={19} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View className="mt-4 flex-row flex-wrap items-center gap-2">
            <StatusBadge label={targetLanguage} icon="language-outline" tone="primary" />
            <StatusBadge label={`CEFR ${currentLevel}`} icon="ribbon-outline" tone="accent" />
            <StatusBadge
              label={`Level ${progress.accountLevel || 1}`}
              icon="trophy-outline"
              tone="streak"
            />
            {currentUser?.isAnonymous ? <StatusBadge label="Khách" tone="neutral" /> : null}
          </View>

          <View className="mt-4 flex-row border-t border-slate-100 pt-4">
            <View className="flex-1 pr-3">
              <View className="flex-row items-center">
                <IconBadge icon="sparkles-outline" tone="streak" size={30} iconSize={16} />
                <Text className="ml-2 text-xs font-semibold text-slate-500">XP tuần này</Text>
              </View>
              <Text className="mt-1 text-2xl font-extrabold text-slate-900">
                {Number(progress.weeklyXp || 0).toFixed(0)}
                <Text className="text-xs font-semibold text-slate-400"> XP</Text>
              </Text>
            </View>
            <View className="flex-1 border-l border-slate-100 pl-4">
              <View className="flex-row items-center">
                <IconBadge icon="flame-outline" tone="streak" size={30} iconSize={16} />
                <Text className="ml-2 text-xs font-semibold text-slate-500">Chuỗi học</Text>
              </View>
              <Text className="mt-1 text-2xl font-extrabold text-slate-900">
                {Number(progress.streakDays || 0)}
                <Text className="text-xs font-semibold text-slate-400"> ngày</Text>
              </Text>
            </View>
          </View>
        </AppCard>

        <SectionHeader
          title="Bảng xếp hạng tuần"
          actionLabel={leaderboardWeekKey}
        />
        <AppCard style={{ marginBottom: spacing.lg }}>
          {leaderboardLoading ? (
            <View>
              {[0, 1, 2].map((item) => (
                <View
                  key={item}
                  className="mb-2 h-14 rounded-xl bg-slate-100"
                />
              ))}
            </View>
          ) : leaderboardError ? (
            <View>
              <Text className="text-sm leading-5 text-amber-700">
                {leaderboardError}
              </Text>
              <AppButton
                title="Thử tải lại"
                icon="refresh-outline"
                variant="secondary"
                onPress={() => setLeaderboardRetry((value) => value + 1)}
                style={{ alignSelf: "flex-start", marginTop: spacing.sm }}
              />
            </View>
          ) : weeklyLeaderboard.length === 0 ? (
            <EmptyStateView
              icon="trophy-outline"
              title="Chưa có xếp hạng tuần này"
              description="Hoàn thành bài kiểm tra hoặc phiên Gia sư AI để ghi XP và xuất hiện trên bảng xếp hạng."
              style={{ paddingVertical: spacing.md }}
            />
          ) : (
            weeklyLeaderboard.map((entry, index) => {
              const rankColor =
                index === 0
                  ? colors.streak
                  : index === 1
                    ? colors.textSecondary
                    : "#B45309";
              return (
                <View
                  key={entry.uid}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: spacing.sm,
                    borderBottomWidth:
                      index < weeklyLeaderboard.length - 1 ? 1 : 0,
                    borderBottomColor: colors.border,
                  }}
                >
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor:
                        index === 0
                          ? colors.streakLight
                          : colors.surfaceAlt,
                      marginRight: spacing.md,
                    }}
                  >
                    {index === 0 ? (
                      <Ionicons name="trophy" size={17} color={rankColor} />
                    ) : (
                      <Text style={{ color: rankColor, fontWeight: "800" }}>
                        {index + 1}
                      </Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      numberOfLines={1}
                      className="text-sm font-bold text-slate-800"
                    >
                      {entry.displayName}
                      {entry.uid === uid ? " · Bạn" : ""}
                    </Text>
                    <Text className="mt-0.5 text-xs text-slate-500">
                      Level {entry.accountLevel} · CEFR {entry.cefrLevel}
                    </Text>
                  </View>
                  <Text className="ml-2 text-sm font-extrabold text-indigo-700">
                    {entry.weeklyXp} XP
                  </Text>
                </View>
              );
            })
          )}
        </AppCard>

        {Object.keys(mistakeProfile.counts || {}).some(
          (type) => Number(mistakeProfile.counts[type]) > 0
        ) ? (
          <AppCard style={{ marginBottom: spacing.lg, backgroundColor: "#FFFBEB" }}>
            <View className="flex-row items-center">
              <IconBadge icon="locate-outline" tone="streak" size={34} iconSize={18} />
              <Text className="ml-2 text-sm font-bold text-amber-900">
                Điểm cần ôn tập
              </Text>
            </View>
            <Text className="mt-2 text-xs leading-5 text-amber-900">
              {Object.entries(mistakeProfile.counts || {})
                .filter(([, count]) => Number(count) > 0)
                .sort((first, second) => Number(second[1]) - Number(first[1]))
                .slice(0, 2)
                .map(
                  ([type, count]) =>
                    `${MISTAKE_TYPE_LABELS[type] || type} (${count})`
                )
                .join(" • ")}
            </Text>
          </AppCard>
        ) : null}

        {/* ======================================================== */}
        {/* 3. KHU VỰC HÀNH ĐỘNG NHANH (QUICK ACTIONS) */}
        {/* ======================================================== */}
        <SectionHeader title="Hoạt động học tập" style={{ marginBottom: 10 }} />
        <View className="mb-3 flex-row">
          <AppCard padded={false} style={{ flex: 1, marginRight: 6 }}>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => navigation.navigate("Chat")}
              className="flex-1 p-4"
            >
              <IconBadge icon="chatbubble-ellipses-outline" tone="primary" />
              <Text className="mt-3 text-base font-bold text-slate-900">Chat AI</Text>
              <Text className="mt-1 text-xs leading-5 text-slate-500">
                Hỏi đáp Việt / Anh
              </Text>
              <Ionicons name="arrow-forward" size={18} color={colors.primary} style={{ marginTop: 12 }} />
            </TouchableOpacity>
          </AppCard>
          <AppCard padded={false} style={{ flex: 1, marginLeft: 6 }}>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => navigation.navigate("Tutor")}
              className="flex-1 p-4"
            >
              <IconBadge icon="chatbubbles-outline" tone="accent" />
              <Text className="mt-3 text-base font-bold text-slate-900">Gia sư AI</Text>
              <Text className="mt-1 text-xs leading-5 text-slate-500">
                Hội thoại theo chủ đề
              </Text>
              <Ionicons name="arrow-forward" size={18} color={colors.accent} style={{ marginTop: 12 }} />
            </TouchableOpacity>
          </AppCard>
        </View>

        <AppCard padded={false} style={{ marginBottom: spacing.lg }}>
          <TouchableOpacity
            activeOpacity={0.82}
            onPress={() => navigation.navigate("Quiz")}
            className="flex-row items-center p-4"
          >
            <IconBadge icon="reader-outline" tone="streak" size={48} iconSize={23} />
            <View className="ml-3 flex-1">
              <Text className="text-base font-bold text-slate-900">Kiểm tra thích ứng</Text>
              <Text className="mt-1 text-xs leading-5 text-slate-500">
                Luyện theo CEFR {currentLevel} và điểm cần cải thiện
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        </AppCard>

        {/* ======================================================== */}
        {/* 4. LỊCH SỬ LUYỆN TẬP GẦN ĐÂY */}
        {/* ======================================================== */}
        <SectionHeader
          title="Bài kiểm tra gần đây"
          actionLabel={recentExercises.length > 0 ? `${recentExercises.length} bài` : undefined}
        />

        {recentLoading && recentExercises.length === 0 ? (
          <View className="mb-4">
            {[0, 1].map((item) => (
              <View
                key={item}
                className="mb-2.5 h-20 rounded-2xl border border-slate-100 bg-white p-4"
              >
                <View className="mb-3 h-3 w-1/3 rounded-full bg-slate-200" />
                <View className="h-3 w-2/3 rounded-full bg-slate-100" />
              </View>
            ))}
          </View>
        ) : recentError ? (
          <View className="mb-4 items-center rounded-2xl border border-amber-100 bg-amber-50 p-5">
            <IconBadge icon="cloud-offline-outline" tone="warning" size={42} />
            <Text className="mt-2 text-sm font-bold text-amber-800">
              Chưa tải được lịch sử
            </Text>
            <Text className="mt-1 text-center text-xs leading-5 text-amber-700">
              {recentError}
            </Text>
            <TouchableOpacity
              onPress={() => setHistoryRetry((value) => value + 1)}
              className="mt-3 rounded-xl bg-amber-100 px-4 py-2"
            >
              <Text className="text-xs font-bold text-amber-800">Thử tải lại</Text>
            </TouchableOpacity>
          </View>
        ) : recentExercises.length === 0 ? (
          /* Trạng thái chưa có bài thi nào */
          <AppCard style={{ marginBottom: spacing.lg }}>
            <EmptyStateView
              icon="document-text-outline"
              title="Chưa có lịch sử làm bài"
              description="Hoàn thành bài kiểm tra đầu tiên để lưu tiến trình và tích lũy điểm."
              actionLabel="Bắt đầu kiểm tra"
              onAction={() => navigation.navigate("Quiz")}
            />
          </AppCard>
        ) : (
          /* Danh sách các bài tập gần đây */
          <View className="space-y-2.5">
            {recentExercises.map((exercise) => {
              const total = exercise.totalQuestions || 5;
              const scoreVal = Number(exercise.score) || 0;
              const displayScore = Number.isInteger(scoreVal)
                ? String(scoreVal)
                : scoreVal.toFixed(1);
              const percentage = Math.round((scoreVal / total) * 100);
              const isHigh = percentage >= 70;

              return (
                <TouchableOpacity
                  key={exercise.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Xem lại bài kiểm tra ${exercise.topic || "Trắc nghiệm tổng hợp"}, ${displayScore} trên ${total}`}
                  activeOpacity={0.78}
                  onPress={() =>
                    navigation.navigate("QuizReview", { exercise })
                  }
                  className="bg-white rounded-2xl p-4 mb-2.5 flex-row items-center justify-between border border-slate-100 shadow-xs"
                >
                  <View className="flex-row items-center flex-1 mr-3">
                    {/* Badge điểm số hình tròn */}
                    <View
                      className={`w-11 h-11 rounded-2xl items-center justify-center mr-3 ${
                        isHigh ? "bg-emerald-50 border border-emerald-200" : "bg-blue-50 border border-blue-200"
                      }`}
                    >
                      <Text
                        className={`text-sm font-extrabold ${
                          isHigh ? "text-emerald-700" : "text-blue-700"
                        }`}
                      >
                        {displayScore}/{total}
                      </Text>
                    </View>

                    {/* Chi tiết chủ đề và thời gian */}
                    <View className="flex-1">
                      <View className="flex-row items-center">
                        <Text
                          numberOfLines={1}
                          className="font-bold text-slate-800 text-sm mr-2 flex-1"
                        >
                          {exercise.topic || "Trắc nghiệm tổng hợp"}
                        </Text>
                        <View className="bg-slate-100 px-2 py-0.5 rounded-md">
                          <Text className="text-[10px] font-bold text-slate-600">
                            {exercise.level || "B1"}
                          </Text>
                        </View>
                      </View>
                      <Text className="text-xs text-slate-400 mt-0.5">
                        {formatExerciseTime(exercise.timestamp)} • Đạt {percentage}%
                      </Text>
                    </View>
                  </View>

                  <Ionicons
                    name="chevron-forward"
                    size={19}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
};

export default HomeScreen;
